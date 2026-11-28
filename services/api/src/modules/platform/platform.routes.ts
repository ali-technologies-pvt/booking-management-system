import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import {
  platformLoginInputSchema,
  setTenantStatusInputSchema,
  tenantListQuerySchema,
  type PlatformSession,
} from '@platform/contracts';
import { auditLogs, platformAdmins, tenants } from '@platform/db';
import type { AppEnv } from '../../env';
import { requirePlatformAdmin } from '../../middleware/platform';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { DUMMY_HASH, verifyPassword } from '../../lib/password';
import { issuePlatformToken } from '../../lib/tokens';
import { parse, readJson } from '../../lib/validate';
import { listTenants, platformStats, tenantDetail } from './platform.repository';

/**
 * The Super Admin Portal API. Platform admins see every business and can suspend or
 * reactivate one. They cannot read client details or touch a business's calendar.
 */
export const platformRoutes = new Hono<AppEnv>()
  .post('/auth/login', async (c) => {
    const input = parse(platformLoginInputSchema, await readJson(c.req.raw));
    const admin = await c.var.db
      .select()
      .from(platformAdmins)
      .where(eq(platformAdmins.email, input.email))
      .get();
    const passwordOk = await verifyPassword(input.password, admin?.passwordHash ?? DUMMY_HASH);
    if (!admin || !passwordOk) {
      throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect');
    }

    const { token, expiresAt } = await issuePlatformToken(admin.id, c.env.JWT_SECRET);
    await c.var.db.insert(auditLogs).values({
      id: newId(),
      tenantId: null,
      actorUserId: admin.id,
      action: 'platform.login',
      entity: 'platform_admin',
      entityId: admin.id,
      ip: c.req.header('CF-Connecting-IP') ?? null,
    });
    const session: PlatformSession = {
      accessToken: token,
      expiresAt,
      admin: { id: admin.id, name: admin.name, email: admin.email },
    };
    return c.json({ data: session });
  })
  .use('/*', requirePlatformAdmin)
  .get('/stats', async (c) => c.json({ data: await platformStats(c.var.db) }))
  .get('/tenants', async (c) => {
    const query = parse(tenantListQuerySchema, {
      search: c.req.query('search') || undefined,
      status: c.req.query('status') || undefined,
      country: c.req.query('country') || undefined,
    });
    return c.json({ data: await listTenants(c.var.db, query) });
  })
  .get('/tenants/:id', async (c) => {
    const detail = await tenantDetail(c.var.db, c.req.param('id'));
    if (!detail) throw notFound('Business');
    return c.json({ data: detail });
  })
  .patch('/tenants/:id/status', async (c) => {
    const id = c.req.param('id');
    const input = parse(setTenantStatusInputSchema, await readJson(c.req.raw));
    const existing = await c.var.db
      .select({ status: tenants.status })
      .from(tenants)
      .where(eq(tenants.id, id))
      .get();
    if (!existing) throw notFound('Business');

    if (existing.status !== input.status) {
      await c.var.db.batch([
        c.var.db
          .update(tenants)
          .set({ status: input.status, updatedAt: Date.now() })
          .where(eq(tenants.id, id)),
        c.var.db.insert(auditLogs).values({
          id: newId(),
          tenantId: id,
          actorUserId: c.var.platformAdminId,
          action:
            input.status === 'suspended'
              ? 'platform.tenant_suspended'
              : 'platform.tenant_reactivated',
          entity: 'tenant',
          entityId: id,
          note: input.reason,
          ip: c.req.header('CF-Connecting-IP') ?? null,
        }),
      ]);
    }
    const detail = await tenantDetail(c.var.db, id);
    return c.json({ data: detail });
  });
