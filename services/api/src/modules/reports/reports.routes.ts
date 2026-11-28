import { Hono } from 'hono';
import { reportQuerySchema } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse } from '../../lib/validate';
import { findDefaultBranch } from '../tenants/tenants.repository';
import { loadReport } from './reports.service';

/** Numbers for the owner and managers: visits, money, busiest services and people. */
export const reportRoutes = new Hono<AppEnv>()
  .use('/reports', requireAuth, requirePermission('viewReports'))
  .get('/reports', async (c) => {
    const query = parse(reportQuerySchema, c.req.query());
    const branch = await findDefaultBranch(c.var.db, c.var.auth.tenantId);
    const report = await loadReport(
      c.var.db,
      { tenantId: c.var.auth.tenantId, timeZone: branch.timezone, currency: c.var.tenant.currency },
      query,
    );
    return c.json({ data: report });
  });
