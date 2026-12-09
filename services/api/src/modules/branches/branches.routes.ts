import { Hono } from 'hono';
import {
  branchInputSchema,
  setServiceBranchesInputSchema,
  type PublicBranch,
} from '@platform/contracts';
import { auditLogs } from '@platform/db';
import type { AppEnv } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { publishLive } from '../../lib/live';
import { parse, readJson } from '../../lib/validate';
import { assertBranchAccess, requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { findService } from '../catalog/catalog.repository';
import { assertCanAddBranch } from '../console/entitlements';
import {
  branchInUse,
  createBranch,
  deleteBranch,
  findBranch,
  listBranches,
  makeDefaultBranch,
  replaceServiceBranches,
  serviceBranchMap,
  updateBranch,
} from './branches.repository';

/** Only people who can see every branch may open or remove one. */
const requireAllBranches = (c: { var: { auth: { branchIds?: string[] | null } } }) => {
  if (c.var.auth.branchIds) {
    throw new AppError('FORBIDDEN', 'Only someone with access to every branch can do this');
  }
};

export const branchRoutes = new Hono<AppEnv>()
  /** The booking site's list of locations: open branches only, without private details. */
  .get('/public/branches', resolvePublicTenant, async (c) => {
    const list = await listBranches(c.var.db, c.var.tenant.id, c.var.tenant.currency, {
      activeOnly: true,
    });
    const data: PublicBranch[] = list.map((b) => ({
      id: b.id,
      name: b.name,
      address: b.address,
      city: b.city,
      region: b.region,
      postalCode: b.postalCode,
      country: b.country,
      timezone: b.timezone,
      currency: b.currency,
      phone: b.phone,
      email: b.email,
      mapUrl: b.mapUrl,
      openingHours: b.openingHours,
      taxName: b.taxName,
      taxRateBps: b.taxRateBps,
      pricesIncludeTax: b.pricesIncludeTax,
      isDefault: b.isDefault,
    }));
    return c.json({ data });
  })
  /** Branches this person may see, including closed ones (for history and reports). */
  .get('/branches', requireAuth, async (c) => {
    return c.json({
      data: await listBranches(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, {
        ids: c.var.auth.branchIds ?? null,
      }),
    });
  })
  .post('/branches', requireAuth, requirePermission('manageBranches'), async (c) => {
    requireAllBranches(c);
    const input = parse(branchInputSchema, await readJson(c.req.raw));
    if (input.active) await assertCanAddBranch(c.var.db, c.var.auth.tenantId);
    const id = await createBranch(c.var.db, c.var.auth.tenantId, input);
    await c.var.db.insert(auditLogs).values({
      id: newId(),
      tenantId: c.var.auth.tenantId,
      actorUserId: c.var.auth.userId,
      action: 'branch.created',
      entity: 'branch',
      entityId: id,
    });
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: null });
    return c.json(
      { data: await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, id) },
      201,
    );
  })
  .put('/branches/:id', requireAuth, requirePermission('manageBranches'), async (c) => {
    const id = c.req.param('id');
    assertBranchAccess(c, id);
    const current = await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, id);
    if (!current) throw notFound('Branch');
    const input = parse(branchInputSchema, await readJson(c.req.raw));
    if (current.isDefault && !input.active) {
      throw new AppError(
        'VALIDATION_FAILED',
        'The main branch cannot be closed. Make another branch the main one first.',
      );
    }
    if (!current.active && input.active) await assertCanAddBranch(c.var.db, c.var.auth.tenantId);
    await updateBranch(c.var.db, c.var.auth.tenantId, id, input);
    await c.var.db.insert(auditLogs).values({
      id: newId(),
      tenantId: c.var.auth.tenantId,
      actorUserId: c.var.auth.userId,
      action: current.active && !input.active ? 'branch.closed' : 'branch.updated',
      entity: 'branch',
      entityId: id,
    });
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: null });
    return c.json({
      data: await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, id),
    });
  })
  .post('/branches/:id/default', requireAuth, requirePermission('manageSettings'), async (c) => {
    const id = c.req.param('id');
    if (!(await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, id))) {
      throw notFound('Branch');
    }
    await makeDefaultBranch(c.var.db, c.var.auth.tenantId, id);
    return c.json({
      data: await listBranches(c.var.db, c.var.auth.tenantId, c.var.tenant.currency),
    });
  })
  .delete('/branches/:id', requireAuth, requirePermission('manageBranches'), async (c) => {
    requireAllBranches(c);
    const id = c.req.param('id');
    const branch = await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, id);
    if (!branch) throw notFound('Branch');
    if (branch.isDefault) {
      throw new AppError('VALIDATION_FAILED', 'The main branch cannot be removed.');
    }
    if (await branchInUse(c.var.db, c.var.auth.tenantId, id)) {
      throw new AppError(
        'VALIDATION_FAILED',
        'This branch has a team or bookings, so its history is kept. Close it instead.',
      );
    }
    await deleteBranch(c.var.db, c.var.auth.tenantId, id);
    return c.body(null, 204);
  })
  /** A service's price and availability at each branch. */
  .get('/services/:id/branches', requireAuth, async (c) => {
    const id = c.req.param('id');
    const map = await serviceBranchMap(c.var.db, c.var.auth.tenantId, [id]);
    return c.json({ data: map.get(id) ?? [] });
  })
  .put('/services/:id/branches', requireAuth, requirePermission('manageCatalog'), async (c) => {
    const id = c.req.param('id');
    if (!(await findService(c.var.db, c.var.auth.tenantId, id))) throw notFound('Service');
    const { branches: list } = parse(setServiceBranchesInputSchema, await readJson(c.req.raw));
    const own = new Set(
      (await listBranches(c.var.db, c.var.auth.tenantId, c.var.tenant.currency)).map((b) => b.id),
    );
    for (const entry of list) {
      if (!own.has(entry.branchId)) throw notFound('Branch');
      assertBranchAccess(c, entry.branchId);
    }
    // People limited to some branches only change those; the others are kept as they were.
    const kept = c.var.auth.branchIds
      ? ((await serviceBranchMap(c.var.db, c.var.auth.tenantId, [id])).get(id) ?? []).filter(
          (b) => !c.var.auth.branchIds?.includes(b.branchId),
        )
      : [];
    await replaceServiceBranches(c.var.db, c.var.auth.tenantId, id, [...kept, ...list]);
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: null });
    const map = await serviceBranchMap(c.var.db, c.var.auth.tenantId, [id]);
    return c.json({ data: map.get(id) ?? [] });
  });
