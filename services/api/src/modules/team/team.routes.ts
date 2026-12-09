import { Hono } from 'hono';
import {
  addTeamLoginInputSchema,
  changePasswordInputSchema,
  idSchema,
  updateTeamLoginInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import {
  addTeamLogin,
  changeOwnPassword,
  listTeamLogins,
  removeTeamLogin,
  resetTeamPassword,
  updateTeamLogin,
} from './team.service';

/** Business Portal logins: who can sign in, with which role, as which team member. */
export const teamRoutes = new Hono<AppEnv>()
  .put('/me/password', requireAuth, async (c) => {
    const input = parse(changePasswordInputSchema, await readJson(c.req.raw));
    await changeOwnPassword(c.var.db, c.var.auth, input);
    return c.body(null, 204);
  })
  .use('/team/*', requireAuth, requirePermission('manageLogins'))
  .use('/team', requireAuth, requirePermission('manageLogins'))
  .get('/team', async (c) => c.json({ data: await listTeamLogins(c.var.db, c.var.auth.tenantId) }))
  .post('/team', async (c) => {
    const input = parse(addTeamLoginInputSchema, await readJson(c.req.raw));
    return c.json({ data: await addTeamLogin(c.var.db, c.var.auth, input) }, 201);
  })
  .patch('/team/:userId', async (c) => {
    const userId = parse(idSchema, c.req.param('userId'));
    const input = parse(updateTeamLoginInputSchema, await readJson(c.req.raw));
    return c.json({ data: await updateTeamLogin(c.var.db, c.var.auth, userId, input) });
  })
  .delete('/team/:userId', async (c) => {
    await removeTeamLogin(c.var.db, c.var.auth, parse(idSchema, c.req.param('userId')));
    return c.body(null, 204);
  })
  .post('/team/:userId/reset-password', async (c) => {
    const userId = parse(idSchema, c.req.param('userId'));
    return c.json({ data: await resetTeamPassword(c.var.db, c.var.auth, userId) });
  });
