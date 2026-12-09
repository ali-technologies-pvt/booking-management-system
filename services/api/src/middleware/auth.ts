import { and, eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { memberships } from '@platform/db';
import { can, type Permission } from '@platform/contracts';
import type { AppEnv, AuthContext } from '../env';
import { AppError } from '../lib/errors';
import { readAccessToken } from '../lib/tokens';
import { findTenantById } from '../modules/tenants/tenants.repository';

/**
 * Requires a valid staff access token. Loads the tenant from the token (never from the
 * request body) and refuses suspended tenants.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (!token) throw new AppError('UNAUTHENTICATED', 'Please sign in');

  const auth = await readAccessToken(token, c.env.JWT_SECRET);
  const tenant = await findTenantById(c.var.db, auth.tenantId);
  if (!tenant) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  if (tenant.status !== 'active')
    throw new AppError('TENANT_SUSPENDED', 'This account is suspended');

  // Branch access is read fresh on every request, so taking a branch away works at once.
  const member = auth.impersonatorId
    ? null
    : await c.var.db
        .select({ branchIds: memberships.branchIds })
        .from(memberships)
        .where(and(eq(memberships.userId, auth.userId), eq(memberships.tenantId, auth.tenantId)))
        .get();
  if (!auth.impersonatorId && !member)
    throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  const allowed = auth.role === 'owner' ? null : (member?.branchIds ?? null);
  const picked = c.req.header('X-Branch') ?? c.req.query('branchId') ?? '';
  const selected = picked && picked !== 'all' ? picked : null;
  if (selected && allowed && !allowed.includes(selected)) {
    throw new AppError('FORBIDDEN', 'You do not have access to this branch');
  }

  c.set('auth', { ...auth, branchIds: allowed });
  c.set('branchId', selected);
  c.set('tenant', tenant);
  await next();
});

/**
 * The branches a list should show: the one picked in the switcher, else every branch this
 * person may see (null = no filter at all).
 */
export const branchScope = (c: { var: { auth: AuthContext; branchId: string | null } }) =>
  c.var.branchId ? [c.var.branchId] : (c.var.auth.branchIds ?? null);

/** Throws unless this person may work with the branch. */
export const assertBranchAccess = (c: { var: { auth: AuthContext } }, branchId: string): void => {
  const allowed = c.var.auth.branchIds;
  if (allowed && !allowed.includes(branchId)) {
    throw new AppError('FORBIDDEN', 'You do not have access to this branch');
  }
};

/** Allows the request only if the signed-in role has the permission. Use after requireAuth. */
export const requirePermission = (permission: Permission) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!can(c.var.auth.role, permission)) {
      throw new AppError('FORBIDDEN', 'Your role cannot do this');
    }
    await next();
  });
