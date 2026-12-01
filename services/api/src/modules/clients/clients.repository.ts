import {
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  like,
  max,
  min,
  or,
  sql,
  sum,
} from 'drizzle-orm';
import type { Client, ClientDetails, ClientListItem } from '@platform/contracts';
import { appointments, clients, type Database } from '@platform/db';
import { newId } from '../../lib/ids';

const toClient = (row: typeof clients.$inferSelect): Client => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  marketingConsent: row.marketingConsent,
  createdAt: new Date(row.createdAt).toISOString(),
});

/**
 * Finds the client by phone number (unique per business) or creates them.
 * Returning clients get their name and email refreshed; marketing consent only ever
 * moves from "no" to "yes" here, never silently back.
 */
export const upsertClient = async (
  db: Database,
  tenantId: string,
  details: ClientDetails,
): Promise<string> => {
  // One statement, so two bookings from the same new client at the same moment (a double tap,
  // or two tabs) cannot collide on the unique phone number.
  const row = await db
    .insert(clients)
    .values({ id: newId(), tenantId, ...details })
    .onConflictDoUpdate({
      target: [clients.tenantId, clients.phone],
      set: {
        name: details.name,
        email: details.email,
        marketingConsent: sql`(${clients.marketingConsent} OR ${details.marketingConsent ? 1 : 0})`,
        updatedAt: Date.now(),
      },
    })
    .returning({ id: clients.id })
    .get();
  return row.id;
};

export const searchClients = async (
  db: Database,
  tenantId: string,
  search: string | undefined,
  nowMs = Date.now(),
  /** Only clients who booked at these branches, with totals from those branches. */
  branchIds: string[] | null = null,
): Promise<ClientListItem[]> => {
  const term = search?.trim();
  if (branchIds && branchIds.length === 0) return [];
  const atBranches = branchIds
    ? exists(
        db
          .select({ one: sql`1` })
          .from(appointments)
          .where(
            and(eq(appointments.clientId, clients.id), inArray(appointments.branchId, branchIds)),
          ),
      )
    : undefined;
  const filter = and(
    eq(clients.tenantId, tenantId),
    term
      ? or(
          like(clients.name, `%${term}%`),
          like(clients.phone, `%${term}%`),
          like(clients.email, `%${term}%`),
        )
      : undefined,
    atBranches,
  );
  const rows = await db
    .select()
    .from(clients)
    .where(filter)
    .orderBy(desc(clients.createdAt))
    .limit(100)
    .all();
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const visited = inArray(appointments.status, ['checked_in', 'completed']);
  const inScope = branchIds ? inArray(appointments.branchId, branchIds) : undefined;
  const [past, upcoming, places] = await Promise.all([
    db
      .select({
        clientId: appointments.clientId,
        visits: count(),
        spent: sum(appointments.priceMinor),
        last: max(appointments.startsAt),
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.tenantId, tenantId),
          inArray(appointments.clientId, ids),
          visited,
          inScope,
        ),
      )
      .groupBy(appointments.clientId)
      .all(),
    db
      .select({ clientId: appointments.clientId, next: min(appointments.startsAt) })
      .from(appointments)
      .where(
        and(
          eq(appointments.tenantId, tenantId),
          inArray(appointments.clientId, ids),
          eq(appointments.status, 'confirmed'),
          gte(appointments.startsAt, nowMs),
          inScope,
        ),
      )
      .groupBy(appointments.clientId)
      .all(),
    db
      .selectDistinct({ clientId: appointments.clientId, branchId: appointments.branchId })
      .from(appointments)
      .where(and(eq(appointments.tenantId, tenantId), inArray(appointments.clientId, ids)))
      .all(),
  ]);
  return rows.map((row) => {
    const p = past.find((x) => x.clientId === row.id);
    const n = upcoming.find((x) => x.clientId === row.id);
    return {
      ...toClient(row),
      visits: p?.visits ?? 0,
      spentMinor: Number(p?.spent ?? 0),
      lastVisitAt: p?.last ? new Date(p.last).toISOString() : null,
      nextVisitAt: n?.next ? new Date(n.next).toISOString() : null,
      branchIds: places.filter((x) => x.clientId === row.id).map((x) => x.branchId),
    };
  });
};

export const findClient = async (
  db: Database,
  tenantId: string,
  clientId: string,
): Promise<Client | null> => {
  const row = await db
    .select()
    .from(clients)
    .where(and(eq(clients.tenantId, tenantId), eq(clients.id, clientId)))
    .get();
  return row ? toClient(row) : null;
};
