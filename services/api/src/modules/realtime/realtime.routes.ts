import { Hono } from 'hono';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';
import { readAccessToken } from '../../lib/tokens';
import { resolvePublicTenant } from '../../middleware/tenant';

/**
 * WebSocket endpoints for live updates. Browsers cannot send headers when opening a
 * WebSocket, so the dashboard passes its access token as `?token=`.
 */
export const realtimeRoutes = new Hono<AppEnv>()
  .get('/realtime/dashboard', async (c) => {
    const token = c.req.query('token');
    if (!token) throw new AppError('UNAUTHENTICATED', 'Please sign in');
    const auth = await readAccessToken(token, c.env.JWT_SECRET);
    const stub = c.env.EVENTS.get(c.env.EVENTS.idFromName(auth.tenantId));
    return stub.fetch('https://events/connect?audience=staff', c.req.raw);
  })
  .get('/public/realtime', resolvePublicTenant, async (c) => {
    const stub = c.env.EVENTS.get(c.env.EVENTS.idFromName(c.var.tenant.id));
    return stub.fetch('https://events/connect?audience=public', c.req.raw);
  });
