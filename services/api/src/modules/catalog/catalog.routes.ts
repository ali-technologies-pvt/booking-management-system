import { Hono } from 'hono';
import { serviceInputSchema } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse, readJson } from '../../lib/validate';
import { findService, listServices, saveService } from './catalog.repository';
import { publishLive } from '../../lib/live';

/** Services the business offers. Staff manage them; the booking site lists the active ones. */
export const catalogRoutes = new Hono<AppEnv>()
  .get('/public/services', resolvePublicTenant, async (c) => {
    return c.json({ data: await listServices(c.var.db, c.var.tenant.id, { activeOnly: true }) });
  })
  .get('/services', requireAuth, async (c) => {
    return c.json({
      data: await listServices(c.var.db, c.var.auth.tenantId, { activeOnly: false }),
    });
  })
  .post('/services', requireAuth, requirePermission('manageCatalog'), async (c) => {
    const input = parse(serviceInputSchema, await readJson(c.req.raw));
    const id = newId();
    await saveService(c.var.db, c.var.auth.tenantId, id, input, c.var.tenant.currency, 'create');
    return c.json({ data: await findService(c.var.db, c.var.auth.tenantId, id) }, 201);
  })
  .put('/services/:id', requireAuth, requirePermission('manageCatalog'), async (c) => {
    const id = c.req.param('id');
    if (!(await findService(c.var.db, c.var.auth.tenantId, id))) throw notFound('Service');
    const input = parse(serviceInputSchema, await readJson(c.req.raw));
    await saveService(c.var.db, c.var.auth.tenantId, id, input, c.var.tenant.currency, 'update');
    await publishLive(c.env, c.var.auth.tenantId, { type: 'schedule.changed', staffId: null });
    return c.json({ data: await findService(c.var.db, c.var.auth.tenantId, id) });
  });
