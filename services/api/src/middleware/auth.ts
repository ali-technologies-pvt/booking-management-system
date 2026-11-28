import { createMiddleware } from 'hono/factory';
import { can, type Permission } from '@platform/contracts';
import type { AppEnv } from '../env';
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

  c.set('auth', auth);
  c.set('tenant', tenant);
  await next();
});

/** Allows the request only if the signed-in role has the permission. Use after requireAuth. */
export const requirePermission = (permission: Permission) =>
  createMiddleware<AppEnv>(async (c, next) => {
    if (!can(c.var.auth.role, permission)) {
      throw new AppError('FORBIDDEN', 'Your role cannot do this');
    }
    await next();
  });
