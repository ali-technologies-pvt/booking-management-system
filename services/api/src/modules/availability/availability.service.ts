import { and, eq, gt, inArray, lt, ne } from 'drizzle-orm';
import { asBooked, type Availability, type AvailabilityQuery } from '@platform/contracts';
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
  const branch = await findDefaultBranch(db, tenant.id);
  const empty: Availability = { date: query.date, timezone: branch.timezone, slots: [] };

  const found = await findService(db, tenant.id, query.serviceId);
  if (!found || !found.active) throw notFound('Service');
  const asked = asBooked(found, query.packageId);
  if (!asked) throw new AppError('VALIDATION_FAILED', 'Please choose a package');
  const { service } = asked;

  const today = localDateAt(nowMs, branch.timezone);
  const lastBookableDay = addDays(today, tenant.settings.bookingWindowDays);
  if (query.date < today || query.date > lastBookableDay) return empty;

  let staffIds = service.staffIds;
  if (query.staffId) {
    if (!staffIds.includes(query.staffId)) {
      throw new AppError('VALIDATION_FAILED', 'This person does not offer this service');
    }
    staffIds = [query.staffId];
  }
  const team = await listStaff(db, tenant.id, { activeOnly: true, ids: staffIds });
  if (team.length === 0) return empty;

  // Look a day either side so buffers and late bookings near midnight are counted.
  const window: Interval = {
    start: localToUtc(addDays(query.date, -1), 0, branch.timezone),
    end: localToUtc(addDays(query.date, 2), 0, branch.timezone),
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

  const slots = findFreeSlots({
    date: query.date,
    timeZone: branch.timezone,
    service,
    staff: team.map((member) => ({
      staffId: member.id,
      weeklyHours: member.workingHours,
      busy: busyFor(member.id),
    })),
    nowMs,
    minNoticeMin: tenant.settings.minNoticeMin,
  });

  return {
    date: query.date,
    timezone: branch.timezone,
    slots: slots.map((s) => ({
      staffId: s.staffId,
      startsAt: new Date(s.startsAt).toISOString(),
      endsAt: new Date(s.endsAt).toISOString(),
    })),
  };
};
