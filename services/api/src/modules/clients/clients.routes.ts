import { Hono } from 'hono';
import type { AppEnv } from '../../env';
import { branchScope, requireAuth, requirePermission } from '../../middleware/auth';
import { notFound } from '../../lib/errors';
import { listAppointments } from '../appointments/appointments.repository';
import { findClient, searchClients } from './clients.repository';

/** The client list (CRM). Practitioners see bookings, not the full client list. */
export const clientRoutes = new Hono<AppEnv>()
  .use('*', requireAuth, requirePermission('manageBookings'))
  .get('/', async (c) => {
    return c.json({
      data: await searchClients(
        c.var.db,
        c.var.auth.tenantId,
        c.req.query('search'),
        Date.now(),
        branchScope(c),
      ),
    });
  })
  .get('/:id', async (c) => {
    const client = await findClient(c.var.db, c.var.auth.tenantId, c.req.param('id'));
    if (!client) throw notFound('Client');
    const history = await listAppointments(c.var.db, c.var.auth.tenantId, {
      from: 0,
      to: Number.MAX_SAFE_INTEGER,
      clientId: client.id,
    });
    return c.json({ data: { ...client, appointments: history } });
  });
