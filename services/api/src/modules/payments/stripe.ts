import type { Currency, StripeConfig } from '@platform/contracts';
import { AppError } from '../../lib/errors';

/**
 * A small Stripe client for the two things this platform needs: starting a hosted Checkout
 * page and checking that a webhook really came from Stripe. Uses plain fetch and Web Crypto,
 * so it runs in Workers without the Stripe SDK. Card details never touch this code.
 */

const API = 'https://api.stripe.com/v1';
export type Fetcher = typeof fetch;

export interface CheckoutRequest {
  appointmentId: string;
  tenantId: string;
  productName: string;
  amountMinor: number;
  currency: Currency;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  /** Unix seconds. Stripe allows 30 minutes to 24 hours. */
  expiresAt: number;
}

export interface CheckoutSession {
  id: string;
  url: string;
}

const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();

const call = async <T>(
  config: StripeConfig,
  path: string,
  body: Record<string, string>,
  fetcher: Fetcher,
  idempotencyKey?: string,
): Promise<T> => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.secretKey}`,
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let response: Response;
  try {
    response = await fetcher(`${API}${path}`, { method: 'POST', headers, body: form(body) });
  } catch {
    throw new AppError('INTERNAL_ERROR', 'Could not reach the payment provider. Please try again.');
  }
  const json = (await response.json().catch(() => null)) as
    (T & { error?: { message?: string; code?: string } }) | null;
  if (!response.ok || !json) {
    // Stripe's message is for the business (e.g. an invalid key), so it is logged, not shown.
    console.error('stripe error', response.status, json?.error?.code, json?.error?.message);
    throw new AppError(
      'INTERNAL_ERROR',
      'The payment provider refused this payment. Please try again or pay at the clinic.',
    );
  }
  return json;
};

export const createCheckoutSession = async (
  config: StripeConfig,
  request: CheckoutRequest,
  fetcher: Fetcher = fetch,
): Promise<CheckoutSession> => {
  const session = await call<{ id: string; url: string | null }>(
    config,
    '/checkout/sessions',
    {
      mode: 'payment',
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': request.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(request.amountMinor),
      'line_items[0][price_data][product_data][name]': request.productName,
      success_url: request.successUrl,
      cancel_url: request.cancelUrl,
      customer_email: request.customerEmail,
      client_reference_id: request.appointmentId,
      'metadata[appointment_id]': request.appointmentId,
      'metadata[tenant_id]': request.tenantId,
      expires_at: String(request.expiresAt),
    },
    fetcher,
  );
  if (!session.url) throw new AppError('INTERNAL_ERROR', 'The payment page could not be created.');
  return { id: session.id, url: session.url };
};

/** Closes a Checkout page that was never paid, so a client cannot pay twice for one booking. */
export const expireCheckoutSession = async (
  config: StripeConfig,
  sessionId: string,
  fetcher: Fetcher = fetch,
): Promise<void> => {
  try {
    await call(config, `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, {}, fetcher);
  } catch {
    // Already paid, expired or gone: nothing left to close.
  }
};

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

const fromHex = (text: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^(?:[0-9a-f]{2})+$/i.test(text)) return null;
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
};

/** How far a webhook's timestamp may be from now before we treat it as a replay. */
const TOLERANCE_SECONDS = 300;

/**
 * Checks the Stripe-Signature header: HMAC-SHA256 of "<timestamp>.<raw body>" with the
 * webhook signing secret. Must be given the exact raw body, not re-serialised JSON.
 */
export const verifyStripeSignature = async (
  rawBody: string,
  header: string | null | undefined,
  secret: string,
  nowMs = Date.now(),
): Promise<boolean> => {
  if (!header) return false;
  const parts = header.split(',').map((p) => p.trim().split('=') as [string, string]);
  const timestamp = parts.find(([k]) => k === 't')?.[1];
  const signatures = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  const payload = new TextEncoder().encode(`${timestamp}.${rawBody}`);
  for (const signature of signatures) {
    const bytes = fromHex(signature);
    // verify() compares in constant time.
    if (bytes && (await crypto.subtle.verify('HMAC', key, bytes, payload))) return true;
  }
  return false;
};

/** Makes a valid Stripe-Signature header. Used by tests to play the part of Stripe. */
export const signStripePayload = async (
  rawBody: string,
  secret: string,
  timestampSeconds = Math.floor(Date.now() / 1000),
): Promise<string> => {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${timestampSeconds}.${rawBody}`),
  );
  return `t=${timestampSeconds},v1=${hex(signature)}`;
};
