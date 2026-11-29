import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  integrationKindSchema,
  payfastConfigSchema,
  payfastCurrencies,
  smsConfigSchema,
  stripeConfigSchema,
  stripeCurrencies,
  whatsappConfigSchema,
  type IntegrationKind,
  type IntegrationStatus,
  type PayfastConfig,
  type SmsConfig,
  type StripeConfig,
  type WhatsappConfig,
} from '@platform/contracts';
import { tenantIntegrations } from '@platform/db';
import { decryptJson, encryptJson, maskSecret } from '@platform/secrets';
import { loadEntitlements } from '../console/entitlements';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { newId } from '../../lib/ids';
import { AppError } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';

const configSchemas = {
  whatsapp: whatsappConfigSchema,
  sms: smsConfigSchema,
  stripe: stripeConfigSchema,
  payfast: payfastConfigSchema,
} as const;

type AnyConfig = WhatsappConfig | SmsConfig | StripeConfig | PayfastConfig;

/** A short, safe description of a saved connection for the settings screen. */
const summarise = (kind: IntegrationKind, config: AnyConfig): string => {
  if (kind === 'payfast') {
    const payfast = config as PayfastConfig;
    return `${payfast.testMode ? 'Test mode' : 'Live'}, merchant ${payfast.merchantId}, key ${maskSecret(payfast.securedKey)}`;
  }
  if (kind === 'sms') return `Twilio, sender ${(config as SmsConfig).from}`;
  if (kind === 'stripe') {
    const key = (config as StripeConfig).secretKey;
    return `${key.includes('_test_') ? 'Test mode' : 'Live'}, key ${maskSecret(key)}`;
  }
  return `Number ID ${(config as WhatsappConfig).phoneNumberId}, token ${maskSecret((config as WhatsappConfig).accessToken)}`;
};

/**
 * The owner connects the business's own WhatsApp and SMS accounts here. Credentials are
 * encrypted before they reach the database and are never sent back to the browser.
 */
export const integrationRoutes = new Hono<AppEnv>()
  .use('*', requireAuth, requirePermission('manageSettings'))
  .get('/', async (c) => {
    const rows = await c.var.db
      .select()
      .from(tenantIntegrations)
      .where(eq(tenantIntegrations.tenantId, c.var.auth.tenantId))
      .all();

    const statuses: IntegrationStatus[] = await Promise.all(
      integrationKindSchema.options.map(async (kind) => {
        const row = rows.find((r) => r.kind === kind);
        if (!row) return { kind, connected: false, status: null, summary: null };
        const config = await decryptJson<AnyConfig>(row.configEncrypted, c.env.ENCRYPTION_KEY);
        return { kind, connected: true, status: row.status, summary: summarise(kind, config) };
      }),
    );
    return c.json({ data: statuses });
  })
  .put('/:kind', async (c) => {
    const kind = parse(integrationKindSchema, c.req.param('kind'));
    const config = parse(configSchemas[kind], await readJson(c.req.raw));
    await assertIntegrationAllowed(c.var.db, c.var.auth.tenantId, kind);
    if (kind === 'stripe' && !stripeCurrencies.includes(c.var.tenant.currency)) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Stripe is for US and UK businesses. Pakistan businesses connect PayFast.',
      );
    }
    if (kind === 'payfast' && !payfastCurrencies.includes(c.var.tenant.currency)) {
      throw new AppError('VALIDATION_FAILED', 'PayFast is for Pakistan businesses.');
    }
    const configEncrypted = await encryptJson(config, c.env.ENCRYPTION_KEY);
    const tenantId = c.var.auth.tenantId;

    // Saved as active; the first failed send marks it "failed" so the owner sees it in settings.
    await c.var.db
      .insert(tenantIntegrations)
      .values({ id: newId(), tenantId, kind, configEncrypted, status: 'active' })
      .onConflictDoUpdate({
        target: [tenantIntegrations.tenantId, tenantIntegrations.kind],
        set: { configEncrypted, status: 'active', updatedAt: Date.now() },
      });

    const status: IntegrationStatus = {
      kind,
      connected: true,
      status: 'active',
      summary: summarise(kind, config),
    };
    return c.json({ data: status });
  })
  .delete('/:kind', async (c) => {
    const kind = parse(integrationKindSchema, c.req.param('kind'));
    await c.var.db
      .delete(tenantIntegrations)
      .where(
        and(
          eq(tenantIntegrations.tenantId, c.var.auth.tenantId),
          eq(tenantIntegrations.kind, kind),
        ),
      );
    return c.body(null, 204);
  });

const featureByKind = {
  whatsapp: 'whatsapp',
  sms: 'sms',
  stripe: 'onlinePayments',
  payfast: 'onlinePayments',
} as const;

/** Connecting an account is a plan feature; disconnecting is always allowed. */
const assertIntegrationAllowed = async (
  db: AppEnv['Variables']['db'],
  tenantId: string,
  kind: keyof typeof featureByKind,
) => {
  const plan = await loadEntitlements(db, tenantId);
  if (!plan.features[featureByKind[kind]]) {
    throw new AppError(
      'PLAN_LIMIT',
      `Your ${plan.planName ?? 'current'} plan does not include this. Upgrade to connect it.`,
      { feature: featureByKind[kind] },
    );
  }
};
