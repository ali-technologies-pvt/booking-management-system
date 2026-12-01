import { Hono } from 'hono';
import {
  can,
  createAppointmentInputSchema,
  listAppointmentsQuerySchema,
  updateAppointmentStatusInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { branchScope, requireAuth, requirePermission } from '../../middleware/auth';
import { AppError } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';
import { findAppointment, listAppointments } from './appointments.repository';
import { linkedStaffId } from '../team/team.service';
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
    const range: { from: number; to: number; staffId?: string; branchIds?: string[] | null } = {
      from,
      to,
      branchIds: branchScope(c),
    };
    if (query.staffId) range.staffId = query.staffId;
    // Practitioners only ever see their own column, whatever they ask for.
    if (!can(c.var.auth.role, 'manageBookings')) {
      const own = await linkedStaffId(c.var.db, c.var.auth.tenantId, c.var.auth.userId);
      if (!own) return c.json({ data: [] });
      range.staffId = own;
    }
    return c.json({ data: await listAppointments(c.var.db, c.var.auth.tenantId, range) });
  })
  .post('/', requirePermission('manageBookings'), async (c) => {
    const input = parse(createAppointmentInputSchema, await readJson(c.req.raw));
    const appointment = await createAppointment(c.var.db, c.env, c.var.tenant, c.var.auth, input);
    return c.json({ data: appointment }, 201);
  })
  .patch('/:id/status', requirePermission('updateOwnBookings'), async (c) => {
    const { status } = parse(updateAppointmentStatusInputSchema, await readJson(c.req.raw));
    if (!can(c.var.auth.role, 'manageBookings')) {
      // Practitioners run their own day: check in, finish or mark a no-show, nothing else.
      if (!['checked_in', 'completed', 'no_show'].includes(status)) {
        throw new AppError('FORBIDDEN', 'Please ask reception to make this change');
      }
      const own = await linkedStaffId(c.var.db, c.var.auth.tenantId, c.var.auth.userId);
      const visit = await findAppointment(c.var.db, c.var.auth.tenantId, c.req.param('id'));
      if (!own || !visit || visit.staff.id !== own) {
        throw new AppError('FORBIDDEN', 'You can only update your own visits');
      }
    } else if (c.var.auth.branchIds) {
      const visit = await findAppointment(c.var.db, c.var.auth.tenantId, c.req.param('id'));
      if (visit?.branch && !c.var.auth.branchIds.includes(visit.branch.id)) {
        throw new AppError('FORBIDDEN', 'You do not have access to this branch');
      }
    }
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
