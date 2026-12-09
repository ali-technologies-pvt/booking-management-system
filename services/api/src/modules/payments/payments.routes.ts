import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { tenantIntegrations } from '@platform/db';
import { clientPortalUrl, idSchema } from '@platform/contracts';
import { decryptJson } from '@platform/secrets';
import type { StripeConfig } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';
import { parse } from '../../lib/validate';
import type { Context } from 'hono';
import { findTenantById } from '../tenants/tenants.repository';
import { readPayfastResult } from './payfast';
import { findPaymentByRef, loadPayfastConfig } from './payments.repository';
import {
  bookingReturnUrl,
  handlePayfastResult,
  handleStripeEvent,
  type StripeEvent,
} from './payments.service';
import { verifyStripeSignature } from './stripe';

/**
 * Stripe calls this when a client pays. Every business has its own Stripe account and signing
 * secret, so the business id is in the address and the signature is checked against that
 * business's secret before anything is trusted.
 */
export const paymentWebhookRoutes = new Hono<AppEnv>()
  .post('/webhooks/stripe/:tenantId', async (c) => {
    const tenantId = parse(idSchema, c.req.param('tenantId'));
    const row = await c.var.db
      .select()
      .from(tenantIntegrations)
      .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, 'stripe')))
      .get();
    // Same answer for "no such business" and "no Stripe connected", so ids cannot be probed.
    if (!row) throw new AppError('NOT_FOUND', 'Not found');

    const rawBody = await c.req.text();
    const config = await decryptJson<StripeConfig>(row.configEncrypted, c.env.ENCRYPTION_KEY);
    const valid = await verifyStripeSignature(
      rawBody,
      c.req.header('Stripe-Signature'),
      config.webhookSecret,
    );
    if (!valid) throw new AppError('VALIDATION_FAILED', 'Signature check failed');

    let event: StripeEvent;
    try {
      event = JSON.parse(rawBody) as StripeEvent;
    } catch {
      throw new AppError('VALIDATION_FAILED', 'Not valid JSON');
    }
    await handleStripeEvent(c.var.db, c.env, tenantId, event);
    return c.json({ data: { received: true } });
  })
  // PayFast's server-to-server notification (CHECKOUT_URL). It may come as GET or POST.
  .on(['GET', 'POST'], '/webhooks/payfast/:tenantId', async (c) => {
    const tenantId = parse(idSchema, c.req.param('tenantId'));
    const config = await loadPayfastConfig(c.var.db, c.env.ENCRYPTION_KEY, tenantId);
    if (!config) throw new AppError('NOT_FOUND', 'Not found');
    const result = await readPayfastResult(config, await payfastParams(c));
    if (!result) throw new AppError('VALIDATION_FAILED', 'Signature check failed');
    await handlePayfastResult(c.var.db, c.env, tenantId, result);
    return c.json({ data: { received: true } });
  })
  // Where PayFast sends the client's browser back. The result is applied only when its
  // validation hash checks out; either way the client lands on their booking.
  .on(['GET', 'POST'], '/payfast/return/:tenantId', async (c) => {
    const tenantId = parse(idSchema, c.req.param('tenantId'));
    const tenant = await findTenantById(c.var.db, tenantId);
    const config = await loadPayfastConfig(c.var.db, c.env.ENCRYPTION_KEY, tenantId);
    if (!tenant || !config) throw new AppError('NOT_FOUND', 'Not found');
    const params = await payfastParams(c);
    const result = await readPayfastResult(config, params);
    let appointmentId: string | null = null;
    if (result) {
      appointmentId =
        (await handlePayfastResult(c.var.db, c.env, tenantId, result))?.appointmentId ?? null;
    } else if (params.basket_id) {
      appointmentId =
        (await findPaymentByRef(c.var.db, tenantId, params.basket_id, 'payfast'))?.appointmentId ??
        null;
    }
    if (!appointmentId) return c.redirect(clientHome(c.env.CLIENT_PORTAL_URL, tenant.slug), 302);
    const query = result?.paid ? 'paid=1' : 'payment=failed';
    return c.redirect(await bookingReturnUrl(c.env, tenant, appointmentId, query), 302);
  });

/** PayFast's result, from the query string and, for POST, the form body. */
const payfastParams = async (c: Context<AppEnv>): Promise<Record<string, string>> => {
  const params: Record<string, string> = { ...c.req.query() };
  if (c.req.method === 'POST') {
    const body = await c.req.parseBody().catch(() => ({}));
    for (const [key, value] of Object.entries(body)) {
      if (typeof value === 'string') params[key] = value;
    }
  }
  return params;
};

const clientHome = (portalUrl: string, slug: string) => clientPortalUrl(portalUrl, slug, '/');
