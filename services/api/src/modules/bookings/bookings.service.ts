import {
  asBooked,
  discountFor,
  HOLD_MINUTES,
  promotionProblem,
  type Appointment,
  type CreateBookingInput,
  type CreateHoldInput,
  type Hold,
  type Service,
  type Staff,
} from '@platform/contracts';
import type { Database } from '@platform/db';
import { assertCanTakeBooking } from '../console/entitlements';
import type { Env, TenantContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { findAppointment, findAppointmentByHold } from '../appointments/appointments.repository';
import { findService } from '../catalog/catalog.repository';
import { takesOnlinePayments } from '../payments/payments.repository';
import {
  findPromotionByCode,
  redeemPromotion,
  releasePromotion,
} from '../promotions/promotions.repository';
import { upsertClient } from '../clients/clients.repository';
import { findStaff } from '../staff/staff.repository';
import { assertRoomFree, serviceAtStaffBranch } from '../branches/branch-booking';
import { buildSlotRequest, calendarFor } from './calendar';

/** Loads a bookable service and a staff member who performs it, or explains why not. */
export const loadServiceAndStaff = async (
  db: Database,
  tenantId: string,
  serviceId: string,
  staffId: string,
): Promise<{ service: Service; staff: Staff }> => {
  const [service, staff] = await Promise.all([
    findService(db, tenantId, serviceId),
    findStaff(db, tenantId, staffId),
  ]);
  if (!service || !service.active) throw notFound('Service');
  if (!staff || !staff.active) throw notFound('Staff member');
  if (!service.staffIds.includes(staff.id)) {
    throw new AppError('VALIDATION_FAILED', `${staff.displayName} does not offer ${service.name}`);
  }
  return { service, staff };
};

/**
 * The service priced and timed as booked. A service with packages must be booked with one of
 * its active packages; a service without them must not name one.
 */
export const bookedService = (service: Service, packageId: string | null | undefined) => {
  const booked = asBooked(service, packageId);
  if (!booked) {
    throw new AppError(
      'VALIDATION_FAILED',
      packageId
        ? 'This package is no longer available.'
        : `Please choose a package for ${service.name}.`,
    );
  }
  return booked;
};

/** Step 1 of online booking: keep the chosen slot for the client for HOLD_MINUTES. */
export const holdSlot = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  input: CreateHoldInput,
): Promise<Hold> => {
  await assertCanTakeBooking(db, tenant.id, true);
  const loaded = await loadServiceAndStaff(db, tenant.id, input.serviceId, input.staffId);
  const { staff } = loaded;
  const { service } = bookedService(loaded.service, input.packageId);
  const { branch } = await serviceAtStaffBranch(
    db,
    tenant.id,
    tenant.currency,
    loaded.service,
    staff.id,
  );
  const request = buildSlotRequest({
    tenantId: tenant.id,
    service,
    staff,
    startsAt: Date.parse(input.startsAt),
    timeZone: branch.timezone,
    minNoticeMin: tenant.settings.minNoticeMin,
    branchHours: branch.openingHours,
  });
  const startsAt = Date.parse(input.startsAt);
  await assertRoomFree(db, tenant.id, branch, {
    start: startsAt,
    end: startsAt + service.durationMin * 60_000,
  });

  const result = await calendarFor(env, tenant.id, staff.id).placeHold(
    request,
    newId(),
    HOLD_MINUTES,
  );
  if (!result.ok) {
    throw result.reason === 'SLOT_TAKEN'
      ? new AppError('SLOT_TAKEN', 'Someone just took this time. Please pick another one.')
      : new AppError('SLOT_OUTSIDE_HOURS', 'This time is not available for booking.');
  }

  const { hold } = result;
  return {
    holdId: hold.holdId,
    staffId: hold.staffId,
    startsAt: new Date(hold.startsAt).toISOString(),
    endsAt: new Date(hold.endsAt).toISOString(),
    expiresAt: new Date(hold.expiresAt).toISOString(),
  };
};

/**
 * Step 2 of online booking: turn the hold into an appointment.
 * Retrying with the same hold returns the same appointment instead of booking twice.
 */
export const confirmBooking = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  input: CreateBookingInput,
): Promise<{ appointment: Appointment; created: boolean }> => {
  const calendar = calendarFor(env, tenant.id, input.staffId);
  const hold = await calendar.getHold(input.holdId);

  if (!hold) {
    // Either the 10 minutes ran out, or this is a retry of a booking that already went through.
    const existing = await findAppointmentByHold(db, tenant.id, input.holdId);
    if (existing) return { appointment: existing, created: false };
    throw new AppError('HOLD_EXPIRED', 'Your 10 minutes ran out. Please pick the time again.');
  }

  const found = await findService(db, tenant.id, hold.serviceId);
  if (!found || hold.tenantId !== tenant.id) {
    throw new AppError(
      'HOLD_NOT_FOUND',
      'This booking session has ended. Please pick the time again.',
    );
  }
  // The hold only knows the service, so the package is sent again. Its length must match the
  // time that was held, or a short package's hold could be booked as a long one.
  // Priced at the branch where this person works, in that branch's currency.
  const { branch, service: local } = await serviceAtStaffBranch(
    db,
    tenant.id,
    tenant.currency,
    found,
    hold.staffId,
  );
  const { service, package: chosen } = bookedService(local, input.packageId);
  if (hold.endsAt - hold.startsAt !== service.durationMin * 60_000) {
    throw new AppError(
      'HOLD_NOT_FOUND',
      'This booking session has ended. Please pick the time again.',
    );
  }

  // Card needs a connected payment account: Stripe for USD and GBP, PayFast for PKR.
  // Bank transfer has no way to be confirmed yet, so it is not offered.
  if (input.paymentMethod === 'bank_transfer') {
    throw new AppError(
      'VALIDATION_FAILED',
      'Bank transfer is not available. Please pay by card or at the clinic.',
    );
  }
  if (
    input.paymentMethod === 'card' &&
    !(await takesOnlinePayments(db, tenant.id, branch.currency))
  ) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Online payment is not available. Please pay at the clinic.',
    );
  }

  const clientId = await upsertClient(db, tenant.id, input.client);

  // A promo code is used up before the booking is made, in one atomic step, so two clients
  // racing for the last use cannot both get it. It is given back if the booking does not happen.
  let discountMinor = 0;
  let redeemedId: string | null = null;
  if (input.promoCode) {
    const promo = await findPromotionByCode(db, tenant.id, input.promoCode);
    if (!promo || promotionProblem(promo, Date.now())) {
      throw new AppError('VALIDATION_FAILED', 'This promo code is not valid.');
    }
    if (!(await redeemPromotion(db, tenant.id, promo.id))) {
      throw new AppError('VALIDATION_FAILED', 'This promo code is not valid.');
    }
    redeemedId = promo.id;
    discountMinor = discountFor(service.priceMinor, promo);
  }

  let result: Awaited<ReturnType<typeof calendar.confirmHold>>;
  try {
    result = await calendar.confirmHold(input.holdId, {
      id: newId(),
      branchId: branch.id,
      clientId,
      serviceId: service.id,
      packageId: chosen?.id ?? null,
      packageName: chosen?.name ?? null,
      // Card and bank transfer wait for the payment to arrive; pay-at-clinic is confirmed now.
      status: input.paymentMethod === 'pay_at_clinic' ? 'confirmed' : 'pending_payment',
      source: 'online',
      priceMinor: service.priceMinor - discountMinor,
      discountMinor,
      promoCode: input.promoCode,
      currency: branch.currency,
      paymentMethod: input.paymentMethod,
      notes: input.notes,
      actorUserId: null,
    });
  } catch (error) {
    if (redeemedId) await releasePromotion(db, tenant.id, redeemedId);
    throw error;
  }
  // A failed or repeated confirm did not use this code for a new booking.
  if (redeemedId && (!result.ok || !result.created)) {
    await releasePromotion(db, tenant.id, redeemedId);
  }

  if (!result.ok) {
    throw result.reason === 'HOLD_EXPIRED'
      ? new AppError('HOLD_EXPIRED', 'Your 10 minutes ran out. Please pick the time again.')
      : new AppError(
          'HOLD_NOT_FOUND',
          'This booking session has ended. Please pick the time again.',
        );
  }

  const appointment = await findAppointment(db, tenant.id, result.appointmentId);
  if (!appointment) throw new Error(`Appointment ${result.appointmentId} missing after confirm`);

  if (result.created && appointment.status === 'confirmed') {
    await env.NOTIFICATIONS.send({
      type: 'appointment.confirmed',
      tenantId: tenant.id,
      appointmentId: appointment.id,
    });
  }
  return { appointment, created: result.created };
};

/** Lets a client give a slot back early (e.g. they went back to choose another time). */
export const releaseSlot = async (
  env: Env,
  tenantId: string,
  staffId: string,
  holdId: string,
): Promise<void> => {
  await calendarFor(env, tenantId, staffId).releaseHold(holdId);
};
