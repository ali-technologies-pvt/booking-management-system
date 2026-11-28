import { and, eq, gte, lt } from 'drizzle-orm';
import { addDays, localDateAt, localToUtc } from '@platform/scheduling';
import { MAX_REPORT_DAYS, type Report, type ReportQuery } from '@platform/contracts';
import { appointments, clients, services, staff, type Database } from '@platform/db';
import { AppError } from '../../lib/errors';

export interface ReportRow {
  startsAt: number;
  status: string;
  source: string;
  priceMinor: number;
  discountMinor: number;
  promoCode: string | null;
  serviceId: string;
  serviceName: string;
  staffId: string;
  staffName: string;
}

const COUNTED = new Set(['confirmed', 'checked_in', 'completed']);
const percent = (part: number, whole: number) =>
  whole === 0 ? null : Math.round((part / whole) * 1000) / 10;

/** Every local day from `from` to `to`, so quiet days show up as zero instead of vanishing. */
const daysBetween = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
};

/** Turns the visits in a range into the numbers on the Reports page. Pure, so it is easy to test. */
export const buildReport = (
  rows: readonly ReportRow[],
  input: { query: ReportQuery; timeZone: string; currency: string; newClients: number },
): Report => {
  const { query, timeZone } = input;
  const daily = new Map(
    daysBetween(query.from, query.to).map((date) => [date, { date, bookings: 0, revenueMinor: 0 }]),
  );
  const byService = new Map<string, Report['services'][number]>();
  const byStaff = new Map<string, Report['team'][number]>();
  const byPromo = new Map<string, Report['promos'][number]>();
  const totals = {
    bookings: 0,
    completed: 0,
    cancelled: 0,
    noShows: 0,
    earnedMinor: 0,
    upcomingMinor: 0,
    discountsMinor: 0,
  };
  let online = 0;

  for (const row of rows) {
    if (row.status === 'cancelled') totals.cancelled += 1;
    if (row.status === 'no_show') totals.noShows += 1;
    if (!COUNTED.has(row.status)) continue;

    totals.bookings += 1;
    if (row.status === 'completed') totals.completed += 1;
    if (row.status === 'confirmed') totals.upcomingMinor += row.priceMinor;
    else totals.earnedMinor += row.priceMinor;
    totals.discountsMinor += row.discountMinor;
    if (row.source === 'online') online += 1;

    const day = daily.get(localDateAt(row.startsAt, timeZone));
    if (day) {
      day.bookings += 1;
      day.revenueMinor += row.priceMinor;
    }
    const service = byService.get(row.serviceId) ?? {
      serviceId: row.serviceId,
      name: row.serviceName,
      bookings: 0,
      revenueMinor: 0,
    };
    service.bookings += 1;
    service.revenueMinor += row.priceMinor;
    byService.set(row.serviceId, service);

    const person = byStaff.get(row.staffId) ?? {
      staffId: row.staffId,
      name: row.staffName,
      bookings: 0,
      revenueMinor: 0,
    };
    person.bookings += 1;
    person.revenueMinor += row.priceMinor;
    byStaff.set(row.staffId, person);

    if (row.promoCode) {
      const promo = byPromo.get(row.promoCode) ?? {
        code: row.promoCode,
        uses: 0,
        discountMinor: 0,
      };
      promo.uses += 1;
      promo.discountMinor += row.discountMinor;
      byPromo.set(row.promoCode, promo);
    }
  }

  const ranked = <T extends { revenueMinor: number; bookings: number }>(items: Iterable<T>) =>
    [...items].sort((a, b) => b.revenueMinor - a.revenueMinor || b.bookings - a.bookings);

  return {
    from: query.from,
    to: query.to,
    currency: input.currency,
    totals: {
      ...totals,
      noShowRate: percent(totals.noShows, totals.noShows + totals.completed + checkedIn(rows)),
      onlineShare: percent(online, totals.bookings),
      newClients: input.newClients,
    },
    daily: [...daily.values()],
    services: ranked(byService.values()),
    team: ranked(byStaff.values()),
    promos: [...byPromo.values()].sort((a, b) => b.uses - a.uses),
  };
};

const checkedIn = (rows: readonly ReportRow[]) =>
  rows.filter((r) => r.status === 'checked_in').length;

/** Loads the visits for the range (in the business's own days) and builds the report. */
export const loadReport = async (
  db: Database,
  business: { tenantId: string; timeZone: string; currency: string },
  query: ReportQuery,
): Promise<Report> => {
  if (query.to < query.from)
    throw new AppError('VALIDATION_FAILED', 'The end must not be before the start');
  if (daysBetween(query.from, query.to).length > MAX_REPORT_DAYS) {
    throw new AppError('VALIDATION_FAILED', `Pick a range of up to ${MAX_REPORT_DAYS} days`);
  }
  const start = localToUtc(query.from, 0, business.timeZone);
  const end = localToUtc(addDays(query.to, 1), 0, business.timeZone);

  const [rows, joined] = await Promise.all([
    db
      .select({
        startsAt: appointments.startsAt,
        status: appointments.status,
        source: appointments.source,
        priceMinor: appointments.priceMinor,
        discountMinor: appointments.discountMinor,
        promoCode: appointments.promoCode,
        serviceId: appointments.serviceId,
        serviceName: services.name,
        staffId: appointments.staffId,
        staffName: staff.displayName,
      })
      .from(appointments)
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .innerJoin(staff, eq(staff.id, appointments.staffId))
      .where(
        and(
          eq(appointments.tenantId, business.tenantId),
          gte(appointments.startsAt, start),
          lt(appointments.startsAt, end),
        ),
      )
      .all(),
    db
      .select({ id: clients.id })
      .from(clients)
      .where(
        and(
          eq(clients.tenantId, business.tenantId),
          gte(clients.createdAt, start),
          lt(clients.createdAt, end),
        ),
      )
      .all(),
  ]);

  return buildReport(rows, {
    query,
    timeZone: business.timeZone,
    currency: business.currency,
    newClients: joined.length,
  });
};
