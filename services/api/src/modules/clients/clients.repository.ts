import { and, desc, eq, like, or } from 'drizzle-orm';
import type { Client, ClientDetails } from '@platform/contracts';
import { clients, type Database } from '@platform/db';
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
  const existing = await db
    .select()
    .from(clients)
    .where(and(eq(clients.tenantId, tenantId), eq(clients.phone, details.phone)))
    .get();

  if (existing) {
    await db
      .update(clients)
      .set({
        name: details.name,
        email: details.email,
        marketingConsent: existing.marketingConsent || details.marketingConsent,
        updatedAt: Date.now(),
      })
      .where(eq(clients.id, existing.id));
    return existing.id;
  }

  const id = newId();
  await db.insert(clients).values({ id, tenantId, ...details });
  return id;
};

export const searchClients = async (
  db: Database,
  tenantId: string,
  search: string | undefined,
): Promise<Client[]> => {
  const term = search?.trim();
  const filter = term
    ? and(
        eq(clients.tenantId, tenantId),
        or(
          like(clients.name, `%${term}%`),
          like(clients.phone, `%${term}%`),
          like(clients.email, `%${term}%`),
        ),
      )
    : eq(clients.tenantId, tenantId);
  const rows = await db
    .select()
    .from(clients)
    .where(filter)
    .orderBy(desc(clients.createdAt))
    .limit(100)
    .all();
  return rows.map(toClient);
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
