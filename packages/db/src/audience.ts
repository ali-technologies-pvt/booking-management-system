import { and, eq, sql, type SQL } from 'drizzle-orm';
import { clients } from './schema';

const DAY_MS = 86_400_000;

/**
 * Which of a business's clients a campaign may reach: only those who agreed to offers, then
 * narrowed by audience. "recent" visited or booked in the last `recentDays` (or has a visit
 * coming up); "lapsed" has been before but not since.
 */
export const campaignAudienceWhere = (
  tenantId: string,
  audience: 'all' | 'recent' | 'lapsed',
  nowMs: number,
  recentDays = 90,
): SQL => {
  const since = nowMs - recentDays * DAY_MS;
  const visited = sql`exists (select 1 from appointments a where a.tenant_id = ${clients.tenantId} and a.client_id = ${clients.id} and a.status <> 'cancelled')`;
  const recent = sql`exists (select 1 from appointments a where a.tenant_id = ${clients.tenantId} and a.client_id = ${clients.id} and a.status <> 'cancelled' and a.starts_at >= ${since})`;
  const base = and(eq(clients.tenantId, tenantId), eq(clients.marketingConsent, true)) as SQL;
  if (audience === 'recent') return and(base, recent) as SQL;
  if (audience === 'lapsed') return and(base, visited, sql`not ${recent}`) as SQL;
  return base;
};
