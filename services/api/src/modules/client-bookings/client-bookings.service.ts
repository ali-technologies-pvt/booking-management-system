import {
  amountDueForBooking,
  clientChangeableStatuses,
  type Appointment,
  type ClientBooking,
} from '@platform/contracts';
import type { Database } from '@platform/db';
import { signBookingLink, verifyBookingLink } from '@platform/secrets';
import type { Env, TenantContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { findAppointment } from '../appointments/appointments.repository';
import { findService } from '../catalog/catalog.repository';
import { paymentsForAppointment } from '../payments/payments.repository';
import { updateAppointmentStatus } from '../appointments/appointments.service';
import { loadServiceAndStaff } from '../bookings/bookings.service';
import { buildSlotRequest, calendarFor } from '../bookings/calendar';
import { findBranchForStaff } from '../branches/branches.repository';
import { assertRoomFree } from '../branches/branch-booking';
import { formsSummary } from '../forms/forms.service';

const HOUR_MS = 3_600_000;

/**
 * Clients have no accounts. Each booking has a private link (see signBookingLink) that lets the
 * person holding it see, cancel or move that one booking, until the business's cancellation
 * window closes. After that they have to call the business.
 */
export const toClientBooking = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
  nowMs = Date.now(),
): Promise<ClientBooking> => {
  const startsAt = Date.parse(appointment.startsAt);
  const changeableUntil = startsAt - tenant.settings.cancellationHours * HOUR_MS;
  const { id, status, endsAt, service, staff, priceMinor, currency, paymentMethod } = appointment;
  let payment: ClientBooking['payment'] = null;
  if (paymentMethod === 'card') {
    const [full, attempts] = await Promise.all([
      findService(db, tenant.id, service.id),
      paymentsForAppointment(db, tenant.id, id),
    ]);
    payment = {
      // The deposit is worked out from what the client actually pays, after any promo code.
      dueMinor: full ? amountDueForBooking(full, { priceMinor, currency }) : priceMinor,
      paid: attempts.some((p) => p.status === 'paid'),
    };
  }
  return {
    id,
    status,
    startsAt: appointment.startsAt,
    endsAt,
    service,
    staff,
    branch: appointment.branch,
    priceMinor,
    currency,
    paymentMethod,
    linkKey: await signBookingLink(id, env.ENCRYPTION_KEY),
    payment,
    discountMinor: appointment.discountMinor,
    canChange: clientChangeableStatuses.includes(status) && nowMs < changeableUntil,
    changeableUntil: new Date(changeableUntil).toISOString(),
    forms: await formsSummary(db, tenant.id, appointment),
  };
};

/** Loads the booking a link points to. A wrong key looks exactly like a missing booking. */
export const openBookingLink = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointmentId: string,
  key: string,
): Promise<Appointment> => {
  const valid = await verifyBookingLink(appointmentId, key, env.ENCRYPTION_KEY);
  const appointment = valid ? await findAppointment(db, tenant.id, appointmentId) : null;
  if (!appointment) throw notFound('Booking');
  return appointment;
};

const assertChangeable = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
) => {
  const view = await toClientBooking(db, env, tenant, appointment);
  if (view.canChange) return;
  if (!clientChangeableStatuses.includes(appointment.status)) {
    throw new AppError(
      'INVALID_STATUS_CHANGE',
      `This booking is ${appointment.status.replace('_', ' ')} and can no longer be changed`,
    );
  }
  throw new AppError(
    'TOO_LATE_TO_CHANGE',
    `Changes are possible up to ${tenant.settings.cancellationHours} hours before. Please call ${tenant.name}.`,
  );
};

export const cancelByClient = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
): Promise<Appointment> => {
  await assertChangeable(db, env, tenant, appointment);
  return updateAppointmentStatus(db, env, tenant.id, null, appointment.id, 'cancelled');
};

/** Moves the booking to another free time with the same person, then tells the client the new time. */
export const rescheduleByClient = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
  startsAt: string,
): Promise<Appointment> => {
  await assertChangeable(db, env, tenant, appointment);
  const { service, staff } = await loadServiceAndStaff(
    db,
    tenant.id,
    appointment.service.id,
    appointment.staff.id,
  );
  const branch = await findBranchForStaff(db, tenant.id, tenant.currency, staff.id);
  // The visit keeps its own length, which a package may have set.
  const lengthMin = (Date.parse(appointment.endsAt) - Date.parse(appointment.startsAt)) / 60_000;
  const request = buildSlotRequest({
    tenantId: tenant.id,
    service: { ...service, durationMin: lengthMin },
    staff,
    startsAt: Date.parse(startsAt),
    timeZone: branch.timezone,
    minNoticeMin: tenant.settings.minNoticeMin,
    branchHours: branch.openingHours,
  });
  const moveStart = Date.parse(startsAt);
  await assertRoomFree(
    db,
    tenant.id,
    branch,
    { start: moveStart, end: moveStart + lengthMin * 60_000 },
    appointment.id,
  );

  const result = await calendarFor(env, tenant.id, staff.id).moveAppointment(
    request,
    appointment.id,
    null,
  );
  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') throw notFound('Booking');
    throw result.reason === 'SLOT_TAKEN'
      ? new AppError('SLOT_TAKEN', 'Someone just took this time. Please pick another one.')
      : new AppError('SLOT_OUTSIDE_HOURS', 'This time is not available for booking.');
  }

  const moved = await findAppointment(db, tenant.id, appointment.id);
  if (!moved) throw notFound('Booking');
  if (moved.status === 'confirmed') {
    await env.NOTIFICATIONS.send({
      type: 'appointment.rescheduled',
      tenantId: tenant.id,
      appointmentId: moved.id,
      startsAt: moved.startsAt,
    });
  }
  return moved;
};
