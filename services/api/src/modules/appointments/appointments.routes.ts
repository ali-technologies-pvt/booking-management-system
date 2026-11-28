import { Hono } from 'hono';
import {
  createAppointmentInputSchema,
  listAppointmentsQuerySchema,
  updateAppointmentStatusInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { AppError } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';
import { listAppointments } from './appointments.repository';
import { createAppointment, updateAppointmentStatus } from './appointments.service';

const MAX_RANGE_DAYS = 62;

/** The dashboard calendar: list, create and update bookings. */
export const appointmentRoutes = new Hono<AppEnv>()
  .use('*', requireAuth)
  .get('/', requirePermission('viewOwnBookings'), async (c) => {
    const query = parse(listAppointmentsQuerySchema, c.req.query());
    const from = Date.parse(query.from);
    const to = Date.parse(query.to);
    if (to <= from || to - from > MAX_RANGE_DAYS * 86_400_000) {
      throw new AppError('VALIDATION_FAILED', `Pick a range of up to ${MAX_RANGE_DAYS} days`);
    }
    const range: { from: number; to: number; staffId?: string } = { from, to };
    if (query.staffId) range.staffId = query.staffId;
    return c.json({ data: await listAppointments(c.var.db, c.var.auth.tenantId, range) });
  })
  .post('/', requirePermission('manageBookings'), async (c) => {
    const input = parse(createAppointmentInputSchema, await readJson(c.req.raw));
    const appointment = await createAppointment(c.var.db, c.env, c.var.tenant, c.var.auth, input);
    return c.json({ data: appointment }, 201);
  })
  .patch('/:id/status', requirePermission('manageBookings'), async (c) => {
    const { status } = parse(updateAppointmentStatusInputSchema, await readJson(c.req.raw));
    const appointment = await updateAppointmentStatus(
      c.var.db,
      c.env,
      c.var.auth.tenantId,
      c.var.auth.userId,
      c.req.param('id'),
      status,
    );
    return c.json({ data: appointment });
  });
