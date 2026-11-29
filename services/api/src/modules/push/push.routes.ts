import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  pushSubscriptionInputSchema,
  pushUnsubscribeInputSchema,
  type PushConfig,
} from '@platform/contracts';
import { pushSubscriptions } from '@platform/db';
import type { AppEnv } from '../../env';
import { requireAuth } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import { newId } from '../../lib/ids';

/**
 * Notifications on a team member's own phone or computer. Anyone signed in can turn them on
 * for themselves; what they receive is decided by the notifications worker.
 */
export const pushRoutes = new Hono<AppEnv>()
  .use('/push/*', requireAuth)
  .get('/push/config', (c) => {
    const data: PushConfig = { publicKey: c.env.VAPID_PUBLIC_KEY || null };
    return c.json({ data });
  })
  .post('/push/subscribe', async (c) => {
    const input = parse(pushSubscriptionInputSchema, await readJson(c.req.raw));
    const { tenantId, userId } = c.var.auth;
    // The same browser re-subscribing, or a different person signing in on it, takes it over.
    await c.var.db
      .insert(pushSubscriptions)
      .values({
        id: newId(),
        tenantId,
        userId,
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { tenantId, userId, p256dh: input.keys.p256dh, auth: input.keys.auth },
      });
    return c.body(null, 204);
  })
  .post('/push/unsubscribe', async (c) => {
    const { endpoint } = parse(pushUnsubscribeInputSchema, await readJson(c.req.raw));
    await c.var.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, endpoint),
          eq(pushSubscriptions.tenantId, c.var.auth.tenantId),
          eq(pushSubscriptions.userId, c.var.auth.userId),
        ),
      );
    return c.body(null, 204);
  });
