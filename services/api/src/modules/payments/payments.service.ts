import {
  amountDueNow,
  clientPortalUrl,
  PAYMENT_WINDOW_MINUTES,
  type Appointment,
  type Checkout,
} from '@platform/contracts';
import type { Database } from '@platform/db';
import type { Env, TenantContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { findAppointment } from '../appointments/appointments.repository';
import { updateAppointmentStatus } from '../appointments/appointments.service';
import { findService } from '../catalog/catalog.repository';
import {
  audit,
  findPaymentByRef,
  loadStripeConfig,
  paymentsForAppointment,
  recordPayment,
  setPaymentStatus,
} from './payments.repository';
import { createCheckoutSession, expireCheckoutSession, type Fetcher } from './stripe';

const MINUTE_MS = 60_000;

/**
 * A card booking is held for PAYMENT_WINDOW_MINUTES. Within that time the client can open the
 * payment page (again) from their manage link; after it they have to book again.
 */
export const startCheckout = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
  linkKey: string,
  fetcher: Fetcher = fetch,
  nowMs = Date.now(),
): Promise<Checkout> => {
  if (appointment.paymentMethod !== 'card' || appointment.status !== 'pending_payment') {
    throw new AppError('INVALID_STATUS_CHANGE', 'This booking does not need a payment.');
  }
  if (nowMs - Date.parse(appointment.createdAt) > PAYMENT_WINDOW_MINUTES * MINUTE_MS) {
    throw new AppError(
      'TOO_LATE_TO_CHANGE',
      'This booking was not paid in time. Please book again.',
    );
  }
  const config = await loadStripeConfig(db, env.ENCRYPTION_KEY, tenant.id);
  if (!config) throw new AppError('VALIDATION_FAILED', 'Online payment is not available here.');
  const service = await findService(db, tenant.id, appointment.service.id);
  if (!service) throw notFound('Service');

  // Close any earlier payment page first, so one booking can never be paid twice.
  for (const earlier of await paymentsForAppointment(db, tenant.id, appointment.id)) {
    if (earlier.status !== 'pending') continue;
    await expireCheckoutSession(config, earlier.providerRef, fetcher);
    await setPaymentStatus(db, tenant.id, earlier.id, 'expired');
  }

  const amountMinor = amountDueNow({ ...service, priceMinor: appointment.priceMinor });
  const returnPath = `/bookings/${appointment.id}/${linkKey}`;
  const session = await createCheckoutSession(
    config,
    {
      appointmentId: appointment.id,
      tenantId: tenant.id,
      productName: `${service.name} at ${tenant.name}`,
      amountMinor,
      currency: tenant.currency,
      customerEmail: appointment.client.email,
      successUrl: `${clientPortalUrl(env.CLIENT_PORTAL_URL, tenant.slug, returnPath)}${returnQuery(env, 'paid=1')}`,
      cancelUrl: clientPortalUrl(env.CLIENT_PORTAL_URL, tenant.slug, returnPath),
      expiresAt: Math.floor(nowMs / 1000) + 31 * 60,
    },
    fetcher,
  );
  await recordPayment(db, {
    tenantId: tenant.id,
    appointmentId: appointment.id,
    providerRef: session.id,
    amountMinor,
    currency: tenant.currency,
  });
  return { url: session.url };
};

/** Local links already carry ?tenant=, so extra parameters join with & instead of ?. */
const returnQuery = (env: Env, param: string) =>
  new URL(env.CLIENT_PORTAL_URL).hostname === 'localhost' ? `&${param}` : `?${param}`;

/** The slice of a Stripe event this platform reads. Everything else is ignored. */
export interface StripeEvent {
  id: string;
  type: string;
  data: {
    object: { id?: string; payment_status?: string; amount_total?: number; currency?: string };
  };
}

/**
 * Applies a verified Stripe event. Safe to receive twice: a paid payment stays paid and a
 * confirmed booking stays confirmed.
 */
export const handleStripeEvent = async (
  db: Database,
  env: Env,
  tenantId: string,
  event: StripeEvent,
): Promise<void> => {
  const session = event.data.object;
  if (!session.id) return;
  const payment = await findPaymentByRef(db, tenantId, session.id);
  if (!payment) return; // Not a payment this platform started.

  if (event.type === 'checkout.session.expired') {
    if (payment.status === 'pending') await setPaymentStatus(db, tenantId, payment.id, 'expired');
    return;
  }

  const paid =
    (event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded') &&
    session.payment_status === 'paid';
  if (!paid) return;

  // The amount we asked for must be the amount that arrived.
  if (
    session.amount_total !== payment.amountMinor ||
    session.currency?.toUpperCase() !== payment.currency
  ) {
    await setPaymentStatus(db, tenantId, payment.id, 'failed');
    await audit(db, {
      tenantId,
      action: 'payment.amount_mismatch',
      entityId: payment.id,
      note: `Expected ${payment.amountMinor} ${payment.currency}, got ${session.amount_total} ${session.currency}`,
    });
    return;
  }

  await setPaymentStatus(db, tenantId, payment.id, 'paid');
  const appointment = await findAppointment(db, tenantId, payment.appointmentId);
  if (!appointment) return;
  if (appointment.status === 'pending_payment') {
    await updateAppointmentStatus(db, env, tenantId, null, appointment.id, 'confirmed');
  } else if (appointment.status === 'cancelled') {
    // Money arrived for a booking that was already given up. The business needs to refund it.
    await audit(db, {
      tenantId,
      action: 'payment.paid_for_cancelled_booking',
      entityId: payment.id,
      note: 'A payment arrived for a cancelled booking. Refund it from the Stripe dashboard.',
    });
  }
};
