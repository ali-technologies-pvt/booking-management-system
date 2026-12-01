import { and, count, desc, eq, gte, inArray, like, lt, max, or, sql, type SQL } from 'drizzle-orm';
import type {
  Country,
  PlatformStats,
  TenantDetail,
  TenantListQuery,
  TenantSummary,
} from '@platform/contracts';
import {
  appointments,
  auditLogs,
  branches,
  clients,
  memberships,
  plans,
  platformAdmins,
  services,
  staff,
  subscriptions,
  tenantIntegrations,
  tenants,
  users,
  type Database,
} from '@platform/db';

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

/** Bookings that actually happen or happened: not cancelled, not pending payment. */
const realBooking = inArray(appointments.status, [
  'confirmed',
  'checked_in',
  'completed',
  'no_show',
]);

export const platformStats = async (db: Database, nowMs = Date.now()): Promise<PlatformStats> => {
  const dayStart = Math.floor(nowMs / DAY_MS) * DAY_MS;
  const [tenantRows, newTenants, byCountry, today, last30, upcoming, clientCount] =
    await Promise.all([
      db.select({ status: tenants.status, n: count() }).from(tenants).groupBy(tenants.status).all(),
      db
        .select({ n: count() })
        .from(tenants)
        .where(gte(tenants.createdAt, nowMs - 30 * DAY_MS))
        .get(),
      db
        .select({ country: tenants.country, n: count() })
        .from(tenants)
        .groupBy(tenants.country)
        .all(),
      db
        .select({ n: count() })
        .from(appointments)
        .where(
          and(
            realBooking,
            gte(appointments.startsAt, dayStart),
            lt(appointments.startsAt, dayStart + DAY_MS),
          ),
        )
        .get(),
      db
        .select({ n: count() })
        .from(appointments)
        .where(and(realBooking, gte(appointments.createdAt, nowMs - 30 * DAY_MS)))
        .get(),
      db
        .select({ n: count() })
        .from(appointments)
        .where(and(eq(appointments.status, 'confirmed'), gte(appointments.startsAt, nowMs)))
        .get(),
      db.select({ n: count() }).from(clients).get(),
    ]);

  const active = tenantRows.find((r) => r.status === 'active')?.n ?? 0;
  const suspended = tenantRows.find((r) => r.status === 'suspended')?.n ?? 0;
  const tenantsByCountry: Record<Country, number> = { US: 0, GB: 0, PK: 0 };
  for (const row of byCountry) tenantsByCountry[row.country] = row.n;

  return {
    tenants: { total: active + suspended, active, suspended, newLast30Days: newTenants?.n ?? 0 },
    tenantsByCountry,
    bookings: { today: today?.n ?? 0, last30Days: last30?.n ?? 0, upcoming: upcoming?.n ?? 0 },
    clients: clientCount?.n ?? 0,
  };
};

/** One row per business with the numbers the tenant table needs, in a fixed number of queries. */
export const listTenants = async (
  db: Database,
  query: TenantListQuery,
  nowMs = Date.now(),
): Promise<TenantSummary[]> => {
  const filters: SQL[] = [];
  if (query.status) filters.push(eq(tenants.status, query.status));
  if (query.country) filters.push(eq(tenants.country, query.country));
  if (query.search) {
    const term = `%${query.search.toLowerCase()}%`;
    const match = or(like(sql`lower(${tenants.name})`, term), like(tenants.slug, term));
    if (match) filters.push(match);
  }
  return summaries(db, filters, nowMs);
};

const summaries = async (db: Database, filters: SQL[], nowMs: number): Promise<TenantSummary[]> => {
  const rows = await db
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      country: tenants.country,
      currency: tenants.currency,
      status: tenants.status,
      createdAt: tenants.createdAt,
      timezone: branches.timezone,
      planId: plans.id,
      planName: plans.name,
      planStatus: subscriptions.status,
      trialEndsAt: subscriptions.trialEndsAt,
      paidUntil: subscriptions.paidUntil,
    })
    .from(tenants)
    .leftJoin(branches, and(eq(branches.tenantId, tenants.id), eq(branches.isDefault, true)))
    .leftJoin(subscriptions, eq(subscriptions.tenantId, tenants.id))
    .leftJoin(plans, eq(plans.id, subscriptions.planId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(tenants.createdAt))
    .limit(500)
    .all();
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);

  const [owners, staffCounts, bookingCounts] = await Promise.all([
    db
      .select({ tenantId: memberships.tenantId, name: users.name, email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.role, 'owner'), inArray(memberships.tenantId, ids)))
      .all(),
    db
      .select({ tenantId: staff.tenantId, n: count() })
      .from(staff)
      .where(and(eq(staff.active, true), inArray(staff.tenantId, ids)))
      .groupBy(staff.tenantId)
      .all(),
    db
      .select({ tenantId: appointments.tenantId, n: count() })
      .from(appointments)
      .where(
        and(
          realBooking,
          gte(appointments.createdAt, nowMs - 30 * DAY_MS),
          inArray(appointments.tenantId, ids),
        ),
      )
      .groupBy(appointments.tenantId)
      .all(),
  ]);

  return rows.map((row) => {
    const owner = owners.find((o) => o.tenantId === row.id);
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      country: row.country,
      currency: row.currency,
      timezone: row.timezone ?? 'UTC',
      status: row.status,
      createdAt: iso(row.createdAt),
      owner: owner ? { name: owner.name, email: owner.email } : null,
      staffCount: staffCounts.find((s) => s.tenantId === row.id)?.n ?? 0,
      bookingsLast30Days: bookingCounts.find((b) => b.tenantId === row.id)?.n ?? 0,
      plan:
        row.planId && row.planName && row.planStatus
          ? {
              id: row.planId,
              name: row.planName,
              status: row.planStatus,
              trialEndsAt: row.trialEndsAt ? iso(row.trialEndsAt) : null,
              paidUntil: row.paidUntil ? iso(row.paidUntil) : null,
            }
          : null,
    };
  });
};

export const tenantDetail = async (db: Database, id: string): Promise<TenantDetail | null> => {
  const [summary] = await summaries(db, [eq(tenants.id, id)], Date.now());
  if (!summary) return null;

  const [serviceCount, clientCount, bookings, integrations, history] = await Promise.all([
    db.select({ n: count() }).from(services).where(eq(services.tenantId, id)).get(),
    db.select({ n: count() }).from(clients).where(eq(clients.tenantId, id)).get(),
    db
      .select({ n: count(), last: max(appointments.createdAt) })
      .from(appointments)
      .where(eq(appointments.tenantId, id))
      .get(),
    db
      .select({ kind: tenantIntegrations.kind })
      .from(tenantIntegrations)
      .where(eq(tenantIntegrations.tenantId, id))
      .all(),
    db
      .select({
        action: auditLogs.action,
        at: auditLogs.at,
        note: auditLogs.note,
        by: platformAdmins.name,
      })
      .from(auditLogs)
      .leftJoin(platformAdmins, eq(platformAdmins.id, auditLogs.actorUserId))
      .where(and(eq(auditLogs.tenantId, id), like(auditLogs.action, 'platform.%')))
      .orderBy(desc(auditLogs.at))
      .limit(20)
      .all(),
  ]);

  return {
    ...summary,
    servicesCount: serviceCount?.n ?? 0,
    clientsCount: clientCount?.n ?? 0,
    bookingsTotal: bookings?.n ?? 0,
    lastBookingAt: bookings?.last ? iso(bookings.last) : null,
    messaging: {
      whatsapp: integrations.some((i) => i.kind === 'whatsapp'),
      sms: integrations.some((i) => i.kind === 'sms'),
    },
    history: history.map((h) => ({ action: h.action, at: iso(h.at), by: h.by, note: h.note })),
  };
};
