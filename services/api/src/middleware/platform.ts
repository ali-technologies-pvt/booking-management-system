import { eq } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import { platformAdmins } from '@platform/db';
import type { AppEnv } from '../env';
import { AppError } from '../lib/errors';
import { readPlatformToken } from '../lib/tokens';

/** Requires a Super Admin Portal token for an admin who still exists. */
export const requirePlatformAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (!token) throw new AppError('UNAUTHENTICATED', 'Please sign in');

  const adminId = await readPlatformToken(token, c.env.JWT_SECRET);
  const admin = await c.var.db
    .select({ id: platformAdmins.id })
    .from(platformAdmins)
    .where(eq(platformAdmins.id, adminId))
    .get();
  if (!admin) throw new AppError('UNAUTHENTICATED', 'Please sign in again');

  c.set('platformAdminId', adminId);
  await next();
});
