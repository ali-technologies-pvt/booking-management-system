import { and, eq } from 'drizzle-orm';
import {
  integrationKindSchema,
  payfastConfigSchema,
  payfastCurrencies,
  smsConfigSchema,
  stripeConfigSchema,
  stripeCurrencies,
  whatsappConfigSchema,
  type Currency,
  type IntegrationKind,
  type IntegrationStatus,
  type NotificationTestInput,
  type NotificationTestResult,
  type PayfastConfig,
  type SmsConfig,
  type StripeConfig,
  type WhatsappConfig,
} from '@platform/contracts';
import { tenantIntegrations, type Database } from '@platform/db';
import { decryptJson, encryptJson, maskSecret } from '@platform/secrets';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse } from '../../lib/validate';

export const configSchemas = {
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

/** Every kind, connected or not, with a safe summary. Secrets never leave this function. */
export const listIntegrations = async (
  db: Database,
  encryptionKey: string,
  tenantId: string,
): Promise<IntegrationStatus[]> => {
  const rows = await db
    .select()
    .from(tenantIntegrations)
    .where(eq(tenantIntegrations.tenantId, tenantId))
    .all();
  return Promise.all(
    integrationKindSchema.options.map(async (kind) => {
      const row = rows.find((r) => r.kind === kind);
      if (!row) return { kind, connected: false, status: null, summary: null };
      const config = await decryptJson<AnyConfig>(row.configEncrypted, encryptionKey);
      return { kind, connected: true, status: row.status, summary: summarise(kind, config) };
    }),
  );
};

/** Checks and encrypts the credentials, then saves them as the business's active account. */
export const saveIntegration = async (
  db: Database,
  encryptionKey: string,
  tenant: { id: string; currency: Currency },
  kind: IntegrationKind,
  raw: unknown,
): Promise<IntegrationStatus> => {
  const config = parse(configSchemas[kind], raw);
  if (kind === 'stripe' && !stripeCurrencies.includes(tenant.currency)) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Stripe is for US and UK businesses. Pakistan businesses connect PayFast.',
    );
  }
  if (kind === 'payfast' && !payfastCurrencies.includes(tenant.currency)) {
    throw new AppError('VALIDATION_FAILED', 'PayFast is for Pakistan businesses.');
  }
  const configEncrypted = await encryptJson(config, encryptionKey);
  // Saved as active; the first failed send marks it "failed" so the owner sees it in settings.
  await db
    .insert(tenantIntegrations)
    .values({ id: newId(), tenantId: tenant.id, kind, configEncrypted, status: 'active' })
    .onConflictDoUpdate({
      target: [tenantIntegrations.tenantId, tenantIntegrations.kind],
      set: { configEncrypted, status: 'active', updatedAt: Date.now() },
    });
  return { kind, connected: true, status: 'active', summary: summarise(kind, config) };
};

export const removeIntegration = async (db: Database, tenantId: string, kind: IntegrationKind) =>
  db
    .delete(tenantIntegrations)
    .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, kind)));

const providerError = async (response: Response) => {
  const text = await response.text().catch(() => '');
  try {
    const json = JSON.parse(text) as {
      error?: { message?: string; error_user_msg?: string };
      message?: string;
    };
    return json.error?.error_user_msg ?? json.error?.message ?? json.message ?? text.slice(0, 200);
  } catch {
    return text.slice(0, 200) || `HTTP ${response.status}`;
  }
};

const GRAPH_API = 'https://graph.facebook.com/v21.0';

/**
 * Sends one real test message with the saved credentials, so the platform team knows the
 * setup works before marking it live. WhatsApp uses Meta's built-in hello_world template,
 * which every account has, so no approved template is needed yet.
 */
export const sendTestMessage = async (
  db: Database,
  encryptionKey: string,
  tenant: { id: string; name: string },
  input: NotificationTestInput,
  fetcher: typeof fetch = fetch,
): Promise<NotificationTestResult> => {
  const row = await db
    .select()
    .from(tenantIntegrations)
    .where(
      and(eq(tenantIntegrations.tenantId, tenant.id), eq(tenantIntegrations.kind, input.channel)),
    )
    .get();
  if (!row) {
    return {
      ok: false,
      message: `Save the ${input.channel === 'sms' ? 'SMS' : 'WhatsApp'} details first.`,
    };
  }
  try {
    if (input.channel === 'whatsapp') {
      const config = await decryptJson<WhatsappConfig>(row.configEncrypted, encryptionKey);
      const headers = {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      };
      const number = await fetcher(
        `${GRAPH_API}/${config.phoneNumberId}?fields=display_phone_number,verified_name,code_verification_status`,
        { headers },
      );
      if (!number.ok) {
        return {
          ok: false,
          message: `Meta refused the number or token: ${await providerError(number)}`,
        };
      }
      const info = (await number.json()) as {
        display_phone_number?: string;
        verified_name?: string;
      };
      const sent = await fetcher(`${GRAPH_API}/${config.phoneNumberId}/messages`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: input.to.replace(/^\+/, ''),
          type: 'template',
          template: { name: 'hello_world', language: { code: 'en_US' } },
        }),
      });
      if (!sent.ok) {
        return {
          ok: false,
          message: `Connected to ${info.display_phone_number ?? 'the number'}, but the test did not send: ${await providerError(sent)}`,
        };
      }
      return {
        ok: true,
        message: `Sent from ${info.display_phone_number ?? 'the number'} (${info.verified_name ?? 'name pending'}). Check ${input.to} on WhatsApp.`,
      };
    }
    const config = await decryptJson<SmsConfig>(row.configEncrypted, encryptionKey);
    const sent = await fetcher(
      `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${config.accountSid}:${config.authToken}`)}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          To: input.to,
          From: config.from,
          Body: `Test from ${tenant.name}: text messages are set up.`,
        }),
      },
    );
    if (!sent.ok) return { ok: false, message: `Twilio refused it: ${await providerError(sent)}` };
    return { ok: true, message: `Sent from ${config.from}. Check ${input.to} for the text.` };
  } catch (error) {
    return { ok: false, message: `Could not reach the provider: ${String(error)}` };
  }
};
