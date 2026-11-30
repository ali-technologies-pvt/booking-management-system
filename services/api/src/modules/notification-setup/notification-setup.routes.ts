import { Hono } from 'hono';
import { notificationSetupRequestSchema } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import { notificationOverview, requestSetup } from './notification-setup.service';

/** Business Portal: see where messaging stands and ask the platform team to set it up. */
export const notificationSetupRoutes = new Hono<AppEnv>()
  .use('*', requireAuth, requirePermission('manageSettings'))
  .get('/', async (c) =>
    c.json({
      data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, c.var.auth.tenantId),
    }),
  )
  .post('/request', async (c) => {
    const details = parse(notificationSetupRequestSchema, await readJson(c.req.raw));
    await requestSetup(c.var.db, c.var.auth.tenantId, c.var.auth.userId, details);
    return c.json(
      {
        data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, c.var.auth.tenantId),
      },
      201,
    );
  });
