import { Hono } from 'hono';
import { loginInputSchema } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import { currentUser, login } from './auth.service';

export const authRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const input = parse(loginInputSchema, await readJson(c.req.raw));
    const session = await login(
      c.var.db,
      input,
      c.env.JWT_SECRET,
      c.req.header('CF-Connecting-IP') ?? null,
    );
    return c.json({ data: session });
  })
  .get('/me', requireAuth, async (c) => {
    const user = await currentUser(c.var.db, c.var.auth);
    return c.json({
      data: {
        user,
        tenant: { id: c.var.tenant.id, slug: c.var.tenant.slug, name: c.var.tenant.name },
      },
    });
  });
