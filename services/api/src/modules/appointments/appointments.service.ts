import {
  allowedStatusChanges,
  type Appointment,
  type AppointmentStatus,
  type CreateAppointmentInput,
} from '@platform/contracts';
import type { Database } from '@platform/db';
import { assertCanTakeBooking } from '../console/entitlements';
import type { AuthContext, Env, TenantContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { publishLive } from '../../lib/live';
import { newId } from '../../lib/ids';
import { buildSlotRequest, calendarFor } from '../bookings/calendar';
import { bookedService, loadServiceAndStaff } from '../bookings/bookings.service';
import { upsertClient } from '../clients/clients.repository';
import { assertRoomFree, serviceAtStaffBranch } from '../branches/branch-booking';

/** Front desk staff limited to some branches can only book there. */
const assertBranchAccessFor = (auth: AuthContext, branchId: string) => {
  if (auth.branchIds && !auth.branchIds.includes(branchId)) {
    throw new AppError('FORBIDDEN', 'You do not have access to this branch');
  }
};
import { changeStatus, findAppointment } from './appointments.repository';

/** Reception books a phone call or walk-in. Goes through the same calendar lock as online bookings. */
export const createAppointment = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  auth: AuthContext,
  input: CreateAppointmentInput,
): Promise<Appointment> => {
  await assertCanTakeBooking(db, tenant.id, false);
  const loaded = await loadServiceAndStaff(db, tenant.id, input.serviceId, input.staffId);
  const { staff } = loaded;
  assertBranchAccessFor(auth, staff.branchId);
  const local = await serviceAtStaffBranch(
    db,
    tenant.id,
    tenant.currency,
    loaded.service,
    staff.id,
  );
  const { branch } = local;
  const { service, package: chosen } = bookedService(local.service, input.packageId);
  const startsAtMs = Date.parse(input.startsAt);
  if (!input.allowOutsideHours) {
    await assertRoomFree(db, tenant.id, branch, {
      start: startsAtMs,
      end: startsAtMs + service.durationMin * 60_000,
    });
  }
  const request = buildSlotRequest({
    tenantId: tenant.id,
    service,
    staff,
    startsAt: Date.parse(input.startsAt),
    timeZone: branch.timezone,
    // Reception can book at short notice; online clients cannot.
    minNoticeMin: 0,
    branchHours: branch.openingHours,
  });
  const clientId = await upsertClient(db, tenant.id, input.client);

  const result = await calendarFor(env, tenant.id, staff.id).bookDirect(
    request,
    {
      id: newId(),
      branchId: branch.id,
      clientId,
      serviceId: service.id,
      packageId: chosen?.id ?? null,
      packageName: chosen?.name ?? null,
      status: 'confirmed',
      source: 'dashboard',
      priceMinor: service.priceMinor,
      currency: branch.currency,
      paymentMethod: 'pay_at_clinic',
      notes: input.notes,
      actorUserId: auth.userId,
    },
    input.allowOutsideHours,
  );

  if (!result.ok) {
    throw result.reason === 'SLOT_TAKEN'
      ? new AppError('SLOT_TAKEN', `${staff.displayName} is already booked at this time`)
      : new AppError('SLOT_OUTSIDE_HOURS', `${staff.displayName} is not working at this time`);
  }

  const appointment = await findAppointment(db, tenant.id, result.appointmentId);
  if (!appointment) throw new Error(`Appointment ${result.appointmentId} missing after booking`);
  await env.NOTIFICATIONS.send({
    type: 'appointment.confirmed',
    tenantId: tenant.id,
    appointmentId: appointment.id,
  });
  return appointment;
};

/**
 * Moves a booking along its life cycle (confirm, check in, complete, cancel, no-show).
 * Only the moves listed in `allowedStatusChanges` are possible, so a completed visit can
 * never be cancelled by mistake.
 */
export const updateAppointmentStatus = async (
  db: Database,
  env: Env,
  tenantId: string,
  /** The staff member making the change, or null for the client themselves. */
  actorUserId: string | null,
  appointmentId: string,
  next: AppointmentStatus,
): Promise<Appointment> => {
  const current = await findAppointment(db, tenantId, appointmentId);
  if (!current) throw notFound('Appointment');
  if (current.status === next) return current;
  if (!allowedStatusChanges[current.status].includes(next)) {
    throw new AppError(
      'INVALID_STATUS_CHANGE',
      `A ${current.status.replace('_', ' ')} booking cannot become ${next.replace('_', ' ')}`,
    );
  }

  await changeStatus(db, tenantId, appointmentId, current.status, next, actorUserId);

  if (next === 'cancelled') {
    await env.NOTIFICATIONS.send({ type: 'appointment.cancelled', tenantId, appointmentId });
  }
  if (next === 'confirmed') {
    await env.NOTIFICATIONS.send({ type: 'appointment.confirmed', tenantId, appointmentId });
  }
  await publishLive(env, tenantId, {
    type: 'appointment.updated',
    staffId: current.staff.id,
    appointmentId,
  });

  const updated = await findAppointment(db, tenantId, appointmentId);
  if (!updated) throw notFound('Appointment');
  return updated;
};
