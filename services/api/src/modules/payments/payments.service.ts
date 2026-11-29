import {
  amountDueNow,
  clientPortalUrl,
  PAYMENT_WINDOW_MINUTES,
  paymentProviderFor,
  tenantInQuery,
  type Appointment,
  type Checkout,
} from '@platform/contracts';
import type { Database } from '@platform/db';
import type { Env, TenantContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { findAppointment } from '../appointments/appointments.repository';
import { updateAppointmentStatus } from '../appointments/appointments.service';
import { findService } from '../catalog/catalog.repository';
import { signBookingLink } from '@platform/secrets';
import { newId } from '../../lib/ids';
import {
  audit,
  findPaymentByRef,
  loadPayfastConfig,
  loadStripeConfig,
  paymentsForAppointment,
  recordPayment,
  setPaymentStatus,
} from './payments.repository';
import {
  getPayfastToken,
  payfastFormFields,
  payfastPaymentUrl,
  type PayfastResult,
} from './payfast';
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
  /** This API's own public origin, for PayFast's return and notification addresses. */
  apiOrigin = '',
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
  if (paymentProviderFor(tenant.currency) === 'payfast') {
    return startPayfastCheckout(db, env, tenant, appointment, fetcher, nowMs, apiOrigin);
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

/**
 * PayFast: get a one-time token for this basket and amount, then hand the browser the form it
 * POSTs to PayFast's payment page. Each attempt is its own basket (the payment id), so an older
 * PayFast page that is paid late still matches its own record.
 */
const startPayfastCheckout = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  appointment: Appointment,
  fetcher: Fetcher,
  nowMs: number,
  apiOrigin: string,
): Promise<Checkout> => {
  const config = await loadPayfastConfig(db, env.ENCRYPTION_KEY, tenant.id);
  if (!config) throw new AppError('VALIDATION_FAILED', 'Online payment is not available here.');
  const service = await findService(db, tenant.id, appointment.service.id);
  if (!service) throw notFound('Service');

  // PayFast pages cannot be closed from here. Earlier attempts are marked expired; if one is
  // paid anyway, its own basket still confirms the booking (see applyPaymentResult).
  for (const earlier of await paymentsForAppointment(db, tenant.id, appointment.id)) {
    if (earlier.status === 'pending') await setPaymentStatus(db, tenant.id, earlier.id, 'expired');
  }

  const amountMinor = amountDueNow({ ...service, priceMinor: appointment.priceMinor });
  const basketId = newId();
  const token = await getPayfastToken(config, basketId, amountMinor, fetcher);
  const back = `${apiOrigin}/v1/payfast/return/${tenant.id}`;
  await recordPayment(db, {
    id: basketId,
    tenantId: tenant.id,
    appointmentId: appointment.id,
    provider: 'payfast',
    providerRef: basketId,
    amountMinor,
    currency: tenant.currency,
  });
  return {
    url: payfastPaymentUrl(config),
    fields: payfastFormFields(config, token, {
      basketId,
      amountMinor,
      description: `${service.name} at ${tenant.name}`,
      customerEmail: appointment.client.email,
      customerPhone: appointment.client.phone,
      returnUrl: back,
      notifyUrl: `${apiOrigin}/v1/webhooks/payfast/${tenant.id}`,
      nowMs,
    }),
  };
};

/**
 * Applies a verified PayFast result and returns the booking it belongs to, so the client can be
 * sent back to it. Safe to receive twice (PayFast reports to the browser and the server).
 */
export const handlePayfastResult = async (
  db: Database,
  env: Env,
  tenantId: string,
  result: PayfastResult,
): Promise<{ appointmentId: string } | null> => {
  const payment = await findPaymentByRef(db, tenantId, result.basketId, 'payfast');
  if (!payment) return null;
  if (result.paid) {
    await applyPaid(db, env, tenantId, payment, 'Refund it from the PayFast merchant portal.');
  } else if (payment.status === 'pending') {
    await setPaymentStatus(db, tenantId, payment.id, 'failed');
  }
  return { appointmentId: payment.appointmentId };
};

/** The private manage link for a booking, where the client lands after paying. */
export const bookingReturnUrl = async (
  env: Env,
  tenant: { slug: string },
  appointmentId: string,
  query: string,
): Promise<string> => {
  const key = await signBookingLink(appointmentId, env.ENCRYPTION_KEY);
  return `${clientPortalUrl(env.CLIENT_PORTAL_URL, tenant.slug, `/bookings/${appointmentId}/${key}`)}${returnQuery(env, query)}`;
};

/** Local links already carry ?tenant=, so extra parameters join with & instead of ?. */
const returnQuery = (env: Env, param: string) =>
  tenantInQuery(new URL(env.CLIENT_PORTAL_URL).hostname) ? `&${param}` : `?${param}`;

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

  await applyPaid(db, env, tenantId, payment, 'Refund it from the Stripe dashboard.');
};

/** Marks a payment paid and confirms its booking. A second call changes nothing. */
const applyPaid = async (
  db: Database,
  env: Env,
  tenantId: string,
  payment: { id: string; appointmentId: string; status: string },
  refundHint: string,
): Promise<void> => {
  if (payment.status !== 'paid') await setPaymentStatus(db, tenantId, payment.id, 'paid');
  const appointment = await findAppointment(db, tenantId, payment.appointmentId);
  if (!appointment) return;
  if (appointment.status === 'pending_payment') {
    await updateAppointmentStatus(db, env, tenantId, null, appointment.id, 'confirmed');
  } else if (appointment.status === 'cancelled' && payment.status !== 'paid') {
    // Money arrived for a booking that was already given up. The business needs to refund it.
    await audit(db, {
      tenantId,
      action: 'payment.paid_for_cancelled_booking',
      entityId: payment.id,
      note: `A payment arrived for a cancelled booking. ${refundHint}`,
    });
  }
};
