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
  /** Only clients who booked at this branch. Null means every client. */
  branchId: string | null = null,
): SQL => {
  const since = nowMs - recentDays * DAY_MS;
  const atBranch = branchId ? sql` and a.branch_id = ${branchId}` : sql``;
  const visited = sql`exists (select 1 from appointments a where a.tenant_id = ${clients.tenantId} and a.client_id = ${clients.id} and a.status <> 'cancelled'${atBranch})`;
  const recent = sql`exists (select 1 from appointments a where a.tenant_id = ${clients.tenantId} and a.client_id = ${clients.id} and a.status <> 'cancelled' and a.starts_at >= ${since}${atBranch})`;
  const consent = and(eq(clients.tenantId, tenantId), eq(clients.marketingConsent, true)) as SQL;
  const base = branchId ? (and(consent, visited) as SQL) : consent;
  if (audience === 'recent') return and(base, recent) as SQL;
  if (audience === 'lapsed') return and(base, visited, sql`not ${recent}`) as SQL;
  return base;
};
