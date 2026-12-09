import { Hono } from 'hono';
import {
  setWorkingHoursInputSchema,
  staffInputSchema,
  timeOffInputSchema,
} from '@platform/contracts';
import { assertCanAddStaff } from '../console/entitlements';
import type { AppEnv } from '../../env';
import {
  assertBranchAccess,
  branchScope,
  requireAuth,
  requirePermission,
} from '../../middleware/auth';
import type { Context } from 'hono';
import { findBranch } from '../branches/branches.repository';
import { resolvePublicTenant } from '../../middleware/tenant';
import { AppError, notFound } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';
import { findDefaultBranch } from '../tenants/tenants.repository';
import {
  addTimeOff,
  createStaff,
  findStaff,
  listStaff,
  replaceWorkingHours,
  updateStaff,
} from './staff.repository';
import { publishLive } from '../../lib/live';

/** The two blocks of one weekday must not overlap, or slots would be counted twice. */
const assertNoOverlappingHours = (
  hours: { weekday: number; startMin: number; endMin: number }[],
) => {
  const sorted = [...hours].sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev && curr && prev.weekday === curr.weekday && curr.startMin < prev.endMin) {
      throw new AppError('VALIDATION_FAILED', 'Working hours overlap on the same day', {
        fields: [{ path: `hours.${i}`, message: 'Overlaps another block on this day' }],
      });
    }
  }
};

/**
 * The branch a team member is added to or moved to: the one asked for, else the branch picked
 * in the switcher, else the main branch. Must be the business's own and one this person may see.
 */
const pickBranch = async (c: Context<AppEnv>, asked: string | null): Promise<string> => {
  const wanted = asked ?? c.var.branchId ?? c.var.auth.branchIds?.[0] ?? null;
  if (!wanted) return (await findDefaultBranch(c.var.db, c.var.auth.tenantId)).id;
  assertBranchAccess(c, wanted);
  const branch = await findBranch(c.var.db, c.var.auth.tenantId, c.var.tenant.currency, wanted);
  if (!branch) throw notFound('Branch');
  return branch.id;
};

export const staffRoutes = new Hono<AppEnv>()
  .get('/public/staff', resolvePublicTenant, async (c) => {
    const branchId = c.req.query('branchId');
    const members = await listStaff(c.var.db, c.var.tenant.id, {
      activeOnly: true,
      branchIds: branchId ? [branchId] : null,
    });
    // The public site only needs names and titles, not working patterns.
    return c.json({
      data: members.map(({ id, displayName, title, bio, photo, branchId: at }) => ({
        id,
        displayName,
        title,
        bio,
        photo,
        branchId: at,
      })),
    });
  })
  .get('/staff', requireAuth, async (c) => {
    return c.json({
      data: await listStaff(c.var.db, c.var.auth.tenantId, {
        activeOnly: false,
        // `scope=all` ignores the switcher (forms that pick people from every branch).
        branchIds: c.req.query('scope') === 'all' ? (c.var.auth.branchIds ?? null) : branchScope(c),
      }),
    });
  })
  .post('/staff', requireAuth, requirePermission('manageStaff'), async (c) => {
    const input = parse(staffInputSchema, await readJson(c.req.raw));
    await assertCanAddStaff(c.var.db, c.var.auth.tenantId);
    const branchId = await pickBranch(c, input.branchId);
    const id = await createStaff(c.var.db, c.var.auth.tenantId, branchId, input);
    return c.json({ data: await findStaff(c.var.db, c.var.auth.tenantId, id) }, 201);
  })
  .put('/staff/:id', requireAuth, requirePermission('manageStaff'), async (c) => {
    const id = c.req.param('id');
    const current = await findStaff(c.var.db, c.var.auth.tenantId, id);
    if (!current) throw notFound('Staff member');
    assertBranchAccess(c, current.branchId);
    const input = parse(staffInputSchema, await readJson(c.req.raw));
    if (input.branchId && input.branchId !== current.branchId) await pickBranch(c, input.branchId);
    await updateStaff(c.var.db, c.var.auth.tenantId, id, input);
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: id });
    return c.json({ data: await findStaff(c.var.db, c.var.auth.tenantId, id) });
  })
  .put('/staff/:id/hours', requireAuth, requirePermission('manageStaff'), async (c) => {
    const id = c.req.param('id');
    const member = await findStaff(c.var.db, c.var.auth.tenantId, id);
    if (!member) throw notFound('Staff member');
    assertBranchAccess(c, member.branchId);
    const { hours } = parse(setWorkingHoursInputSchema, await readJson(c.req.raw));
    assertNoOverlappingHours(hours);
    await replaceWorkingHours(c.var.db, c.var.auth.tenantId, id, hours);
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: id });
    return c.json({ data: await findStaff(c.var.db, c.var.auth.tenantId, id) });
  })
  .post('/staff/:id/time-off', requireAuth, requirePermission('manageStaff'), async (c) => {
    const id = c.req.param('id');
    const member = await findStaff(c.var.db, c.var.auth.tenantId, id);
    if (!member) throw notFound('Staff member');
    assertBranchAccess(c, member.branchId);
    const input = parse(timeOffInputSchema, await readJson(c.req.raw));
    const timeOffId = await addTimeOff(c.var.db, c.var.auth.tenantId, id, input);
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: id });
    return c.json({ data: { id: timeOffId } }, 201);
  });
