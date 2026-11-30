import { Hono } from 'hono';
import { reportQuerySchema } from '@platform/contracts';
import { requireFeature } from '../console/entitlements';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse } from '../../lib/validate';
import { findDefaultBranch } from '../tenants/tenants.repository';
import { loadInsights } from './insights.service';
import { loadReport } from './reports.service';

/** Numbers for the owner and managers: visits, money, busiest services and people. */
export const reportRoutes = new Hono<AppEnv>()
  .use('/reports', requireAuth, requirePermission('viewReports'), requireFeature('reports'))
  .get('/reports', async (c) => {
    const query = parse(reportQuerySchema, c.req.query());
    const branch = await findDefaultBranch(c.var.db, c.var.auth.tenantId);
    const report = await loadReport(
      c.var.db,
      { tenantId: c.var.auth.tenantId, timeZone: branch.timezone, currency: c.var.tenant.currency },
      query,
    );
    return c.json({ data: report });
  })
  .use('/insights', requireAuth, requirePermission('viewReports'), requireFeature('reports'))
  .get('/insights', async (c) => {
    const branch = await findDefaultBranch(c.var.db, c.var.auth.tenantId);
    const insights = await loadInsights(c.var.db, {
      tenantId: c.var.auth.tenantId,
      timeZone: branch.timezone,
      currency: c.var.tenant.currency,
    });
    return c.json({ data: insights });
  });
