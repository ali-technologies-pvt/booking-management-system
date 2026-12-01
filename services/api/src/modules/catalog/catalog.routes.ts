import { Hono } from 'hono';
import { serviceInputSchema } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse, readJson } from '../../lib/validate';
import { findService, listServices, saveService } from './catalog.repository';
import { publishLive } from '../../lib/live';
import { localizeService } from '../branches/branch-booking';
import { listStaff } from '../staff/staff.repository';
import { findBranch, serviceBranchMap, staffIdsAtBranch } from '../branches/branches.repository';

/** Services the business offers. Staff manage them; the booking site lists the active ones. */
export const catalogRoutes = new Hono<AppEnv>()
  .get('/public/services', resolvePublicTenant, async (c) => {
    const all = await listServices(c.var.db, c.var.tenant.id, { activeOnly: true });
    // With a branch picked, prices are that branch's, in its currency, and only its team shows.
    const branchId = c.req.query('branchId');
    if (!branchId) return c.json({ data: all });
    const branch = await findBranch(c.var.db, c.var.tenant.id, c.var.tenant.currency, branchId);
    if (!branch || !branch.active) throw notFound('Branch');
    const [overrides, team] = await Promise.all([
      serviceBranchMap(c.var.db, c.var.tenant.id),
      staffIdsAtBranch(c.var.db, c.var.tenant.id, branch.id),
    ]);
    return c.json({
      data: all
        .map((s) => localizeService(s, branch, overrides.get(s.id), team))
        .filter((s) => s !== null),
    });
  })
  .get('/services', requireAuth, async (c) => {
    return c.json({
      data: await listServices(c.var.db, c.var.auth.tenantId, { activeOnly: false }),
    });
  })
  .post('/services', requireAuth, requirePermission('manageCatalog'), async (c) => {
    const input = parse(serviceInputSchema, await readJson(c.req.raw));
    const id = newId();
    await saveService(c.var.db, c.var.auth.tenantId, id, input, c.var.tenant.currency, 'create');
    return c.json({ data: await findService(c.var.db, c.var.auth.tenantId, id) }, 201);
  })
  .put('/services/:id', requireAuth, requirePermission('manageCatalog'), async (c) => {
    const id = c.req.param('id');
    if (!(await findService(c.var.db, c.var.auth.tenantId, id))) throw notFound('Service');
    const input = parse(serviceInputSchema, await readJson(c.req.raw));
    // People limited to some branches cannot see the others' team, so those links are kept.
    const allowed = c.var.auth.branchIds;
    if (allowed) {
      const current = await findService(c.var.db, c.var.auth.tenantId, id);
      const elsewhere = (await listStaff(c.var.db, c.var.auth.tenantId, { activeOnly: false }))
        .filter((s) => !allowed.includes(s.branchId))
        .map((s) => s.id);
      const kept = (current?.staffIds ?? []).filter((s) => elsewhere.includes(s));
      input.staffIds = [
        ...new Set([...input.staffIds.filter((s) => !elsewhere.includes(s)), ...kept]),
      ];
    }
    await saveService(c.var.db, c.var.auth.tenantId, id, input, c.var.tenant.currency, 'update');
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: null });
    return c.json({ data: await findService(c.var.db, c.var.auth.tenantId, id) });
  });
