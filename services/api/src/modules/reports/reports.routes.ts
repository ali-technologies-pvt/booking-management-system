import { Hono } from 'hono';
import { reportQuerySchema } from '@platform/contracts';
import { requireFeature } from '../console/entitlements';
import type { AppEnv } from '../../env';
import { branchScope, requireAuth, requirePermission } from '../../middleware/auth';
import { parse } from '../../lib/validate';
import type { Context } from 'hono';
import { listBranches } from '../branches/branches.repository';
import { loadInsights } from './insights.service';
import { loadReport } from './reports.service';

/**
 * Whose numbers: one branch (in its own time zone and currency) when one is picked, else
 * every branch this person may see, consolidated in the business currency.
 */
const reportView = async (c: Context<AppEnv>) => {
  const scope = branchScope(c);
  const all = await listBranches(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, {
    ids: c.var.auth.branchIds ?? null,
  });
  const single = scope?.length === 1 ? all.find((b) => b.id === scope[0]) : undefined;
  const main = all.find((b) => b.isDefault) ?? all[0];
  return {
    tenantId: c.var.auth.tenantId,
    timeZone: single?.timezone ?? main?.timezone ?? 'UTC',
    currency:
      single?.currency ??
      (scope ? (all[0]?.currency ?? c.var.tenant.currency) : c.var.tenant.currency),
    branchIds: scope,
    branches: all.map((b) => ({
      id: b.id,
      name: b.name,
      currency: b.currency,
      taxName: b.taxName,
      taxRateBps: b.taxRateBps,
      pricesIncludeTax: b.pricesIncludeTax,
    })),
  };
};

/** Numbers for the owner and managers: visits, money, busiest services and people. */
export const reportRoutes = new Hono<AppEnv>()
  .use('/reports', requireAuth, requirePermission('viewReports'), requireFeature('reports'))
  .get('/reports', async (c) => {
    const query = parse(reportQuerySchema, c.req.query());
    const view = await reportView(c);
    const report = await loadReport(c.var.db, view, query);
    return c.json({ data: report });
  })
  .use('/insights', requireAuth, requirePermission('viewReports'), requireFeature('reports'))
  .get('/insights', async (c) => {
    const view = await reportView(c);
    const insights = await loadInsights(c.var.db, view);
    return c.json({ data: insights });
  });
