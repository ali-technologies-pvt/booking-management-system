import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import { tenantIntegrations } from '@platform/db';
import { idSchema } from '@platform/contracts';
import { decryptJson } from '@platform/secrets';
import type { StripeConfig } from '@platform/contracts';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { handleStripeEvent, type StripeEvent } from './payments.service';
import { verifyStripeSignature } from './stripe';

/**
 * Stripe calls this when a client pays. Every business has its own Stripe account and signing
 * secret, so the business id is in the address and the signature is checked against that
 * business's secret before anything is trusted.
 */
export const paymentWebhookRoutes = new Hono<AppEnv>().post(
  '/webhooks/stripe/:tenantId',
  async (c) => {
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
  },
);
