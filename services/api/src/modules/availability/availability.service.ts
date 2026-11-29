import { and, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import {
  asBooked,
  type Availability,
  type AvailabilityDays,
  type AvailabilityDaysQuery,
  type AvailabilityQuery,
} from '@platform/contracts';
import { appointments, type Database } from '@platform/db';
import {
  addDays,
  findFreeSlots,
  localDateAt,
  localToUtc,
  type Interval,
} from '@platform/scheduling';
import type { Env } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { calendarFor } from '../bookings/calendar';
import { findService } from '../catalog/catalog.repository';
import { listStaff, listTimeOff } from '../staff/staff.repository';
import { findDefaultBranch, type TenantRecord } from '../tenants/tenants.repository';

type Booked = NonNullable<ReturnType<typeof asBooked>>['service'];

/**
 * Free slots for each local date in `dates`, for the given team. Bookings, time off and
 * holds are read once for the whole span, so a month of days costs the same few queries.
 */
const freeSlotsFor = async (
  db: Database,
  env: Env,
  tenant: TenantRecord,
  timeZone: string,
  service: Booked,
  staffIds: string[],
  dates: string[],
  nowMs: number,
) => {
  const team = await listStaff(db, tenant.id, { activeOnly: true, ids: staffIds });
  const result = new Map<string, ReturnType<typeof findFreeSlots>>();
  const [firstDate] = dates;
  const lastDate = dates.at(-1);
  if (team.length === 0 || !firstDate || !lastDate) return result;

  // Look a day either side so buffers and late bookings near midnight are counted.
  const window: Interval = {
    start: localToUtc(addDays(firstDate, -1), 0, timeZone),
    end: localToUtc(addDays(lastDate, 2), 0, timeZone),
  };
  const ids = team.map((s) => s.id);
  const [booked, timeOff, holds] = await Promise.all([
    db
      .select({
        staffId: appointments.staffId,
        start: appointments.blockedStart,
        end: appointments.blockedEnd,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.tenantId, tenant.id),
          inArray(appointments.staffId, ids),
          ne(appointments.status, 'cancelled'),
          lt(appointments.blockedStart, window.end),
          gt(appointments.blockedEnd, window.start),
        ),
      )
      .all(),
    listTimeOff(db, tenant.id, ids, window),
    Promise.all(
      ids.map(async (id) => ({
        staffId: id,
        intervals: await calendarFor(env, tenant.id, id).activeHolds(),
      })),
    ),
  ]);

  const busyFor = (staffId: string): Interval[] => [
    ...booked.filter((b) => b.staffId === staffId),
    ...timeOff.filter((t) => t.staffId === staffId),
    ...(holds.find((h) => h.staffId === staffId)?.intervals ?? []),
  ];
  const staffDays = team.map((member) => ({
    staffId: member.id,
    weeklyHours: member.workingHours,
    busy: busyFor(member.id),
  }));

  for (const date of dates) {
    result.set(
      date,
      findFreeSlots({
        date,
        timeZone,
        service,
        staff: staffDays,
        nowMs,
        minNoticeMin: tenant.settings.minNoticeMin,
      }),
    );
  }
  return result;
};

/** Checks the service and person, and works out the days that can be booked at all. */
const prepare = async (
  db: Database,
  tenant: TenantRecord,
  query: { serviceId: string; packageId?: string; staffId?: string },
  nowMs: number,
) => {
  const branch = await findDefaultBranch(db, tenant.id);
  const found = await findService(db, tenant.id, query.serviceId);
  if (!found || !found.active) throw notFound('Service');
  const asked = asBooked(found, query.packageId);
  if (!asked) throw new AppError('VALIDATION_FAILED', 'Please choose a package');
  const { service } = asked;

  let staffIds = service.staffIds;
  if (query.staffId) {
    if (!staffIds.includes(query.staffId)) {
      throw new AppError('VALIDATION_FAILED', 'This person does not offer this service');
    }
    staffIds = [query.staffId];
  }
  const today = localDateAt(nowMs, branch.timezone);
  const lastBookableDay = addDays(today, tenant.settings.bookingWindowDays);
  return { timeZone: branch.timezone, service, staffIds, today, lastBookableDay };
};

/**
 * Free start times for one service on one day, across every staff member who performs it
 * (or just one, when the client picked a person).
 *
 * This is a fast, read-only answer. The real guarantee comes later: when the client picks
 * a slot, its CalendarDO checks again before holding it.
 */
export const getAvailability = async (
  db: Database,
  env: Env,
  tenant: TenantRecord,
  query: AvailabilityQuery,
  nowMs = Date.now(),
): Promise<Availability> => {
  const { timeZone, service, staffIds, today, lastBookableDay } = await prepare(
    db,
    tenant,
    query,
    nowMs,
  );
  const empty: Availability = { date: query.date, timezone: timeZone, slots: [] };
  if (query.date < today || query.date > lastBookableDay) return empty;

  const byDay = await freeSlotsFor(
    db,
    env,
    tenant,
    timeZone,
    service,
    staffIds,
    [query.date],
    nowMs,
  );
  return {
    date: query.date,
    timezone: timeZone,
    slots: (byDay.get(query.date) ?? []).map((s) => ({
      staffId: s.staffId,
      startsAt: new Date(s.startsAt).toISOString(),
      endsAt: new Date(s.endsAt).toISOString(),
    })),
  };
};

/** The most days one overview looks through. */
const MAX_OVERVIEW_DAYS = 120;

/**
 * How many free start times each day has, from today to the end of the booking window,
 * and the very first free time. Lets the booking page mark days and jump straight to the
 * next free time instead of making the client hunt.
 */
export const getAvailabilityDays = async (
  db: Database,
  env: Env,
  tenant: TenantRecord,
  query: AvailabilityDaysQuery,
  nowMs = Date.now(),
): Promise<AvailabilityDays> => {
  const { timeZone, service, staffIds, today, lastBookableDay } = await prepare(
    db,
    tenant,
    query,
    nowMs,
  );
  const dates: string[] = [];
  for (let d = today; d <= lastBookableDay && dates.length < MAX_OVERVIEW_DAYS; d = addDays(d, 1)) {
    dates.push(d);
  }
  const byDay = await freeSlotsFor(db, env, tenant, timeZone, service, staffIds, dates, nowMs);
  const days = dates.map((date) => ({
    date,
    // Count start times, not people, so "anyone" does not double up.
    free: new Set((byDay.get(date) ?? []).map((s) => s.startsAt)).size,
  }));
  const firstDay = dates.map((d) => byDay.get(d) ?? []).find((slots) => slots.length > 0);
  const first = firstDay?.reduce((a, b) => (b.startsAt < a.startsAt ? b : a));
  return {
    timezone: timeZone,
    lastBookableDay,
    days,
    nextFree: first
      ? {
          date: localDateAt(first.startsAt, timeZone),
          startsAt: new Date(first.startsAt).toISOString(),
          staffId: first.staffId,
        }
      : null,
  };
};
