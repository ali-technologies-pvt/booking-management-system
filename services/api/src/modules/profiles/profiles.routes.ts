import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { idSchema, updateMyProfileInputSchema } from '@platform/contracts';
import { staff, users } from '@platform/db';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { publishLive } from '../../lib/live';
import { readPhoto, removeProfilePhoto, storeProfilePhoto } from '../../lib/photos';
import { parse, readJson } from '../../lib/validate';
import { currentUser } from '../auth/auth.service';
import { linkedStaffId } from '../team/team.service';

/**
 * Profiles for the people who work at a business: their own name, phone and photo, and a
 * manager setting a team member's photo. A photo on a team member is shown to clients at once.
 */
export const profileRoutes = new Hono<AppEnv>()
  .use('/me/*', requireAuth)
  .put('/me/profile', async (c) => {
    const input = parse(updateMyProfileInputSchema, await readJson(c.req.raw));
    await c.var.db
      .update(users)
      .set({ name: input.name, phone: input.phone })
      .where(eq(users.id, c.var.auth.userId));
    return c.json({ data: await currentUser(c.var.db, c.var.auth) });
  })
  .post('/me/photo', async (c) => {
    const { db, auth } = c.var;
    const file = await readPhoto(c.req.raw);
    const me = await db
      .select({ photo: users.photoPath })
      .from(users)
      .where(eq(users.id, auth.userId))
      .get();
    const path = await storeProfilePhoto(c.env, auth.tenantId, file, me?.photo ?? null);
    await db.update(users).set({ photoPath: path }).where(eq(users.id, auth.userId));
    // The person's calendar column shows the same face to clients.
    const staffId = await linkedStaffId(db, auth.tenantId, auth.userId);
    if (staffId) {
      await db
        .update(staff)
        .set({ photoPath: path })
        .where(and(eq(staff.id, staffId), eq(staff.tenantId, auth.tenantId)));
      await publishLive(c.env, auth.tenantId, { type: 'schedule.changed', staffId });
    }
    return c.json({ data: await currentUser(db, auth) });
  })
  .delete('/me/photo', async (c) => {
    const { db, auth } = c.var;
    const me = await db
      .select({ photo: users.photoPath })
      .from(users)
      .where(eq(users.id, auth.userId))
      .get();
    await db.update(users).set({ photoPath: null }).where(eq(users.id, auth.userId));
    const staffId = await linkedStaffId(db, auth.tenantId, auth.userId);
    if (staffId) {
      await db
        .update(staff)
        .set({ photoPath: null })
        .where(and(eq(staff.id, staffId), eq(staff.tenantId, auth.tenantId)));
      await publishLive(c.env, auth.tenantId, { type: 'schedule.changed', staffId });
    }
    await removeProfilePhoto(c.env, auth.tenantId, me?.photo ?? null);
    return c.json({ data: await currentUser(db, auth) });
  })
  .post('/staff/:id/photo', requireAuth, requirePermission('manageStaff'), async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const row = await db
      .select({ photo: staff.photoPath, userId: staff.userId })
      .from(staff)
      .where(and(eq(staff.id, id), eq(staff.tenantId, auth.tenantId)))
      .get();
    if (!row) throw notFound('Team member');
    const file = await readPhoto(c.req.raw);
    const path = await storeProfilePhoto(c.env, auth.tenantId, file, row.photo);
    await db.update(staff).set({ photoPath: path }).where(eq(staff.id, id));
    if (row.userId) await db.update(users).set({ photoPath: path }).where(eq(users.id, row.userId));
    await publishLive(c.env, auth.tenantId, { type: 'schedule.changed', staffId: id });
    return c.json({ data: { photo: path } });
  })
  .delete('/staff/:id/photo', requireAuth, requirePermission('manageStaff'), async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const row = await db
      .select({ photo: staff.photoPath, userId: staff.userId })
      .from(staff)
      .where(and(eq(staff.id, id), eq(staff.tenantId, auth.tenantId)))
      .get();
    if (!row) throw notFound('Team member');
    await db.update(staff).set({ photoPath: null }).where(eq(staff.id, id));
    if (row.userId) await db.update(users).set({ photoPath: null }).where(eq(users.id, row.userId));
    await removeProfilePhoto(c.env, auth.tenantId, row.photo);
    await publishLive(c.env, auth.tenantId, { type: 'schedule.changed', staffId: id });
    return c.json({ data: { photo: null } });
  });
