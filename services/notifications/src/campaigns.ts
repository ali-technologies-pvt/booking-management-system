import { and, asc, eq, gt, sql } from 'drizzle-orm';
import {
  brandingSchema,
  currentBranding,
  businessProfileSchema,
  clientPortalUrl,
  defaultBranding,
  type Country,
  type NotificationJob,
  type SmsConfig,
} from '@platform/contracts';
import {
  branches,
  campaignAudienceWhere,
  campaigns,
  clients,
  notifications,
  promotions,
  tenantIntegrations,
  tenants,
  type Database,
} from '@platform/db';
import {
  campaignEmail,
  campaignSms,
  isEmailAddress,
  offerText,
  sendEmailBatch,
  untilText,
  type EmailMessage,
  type EmailSettings,
  type Fetcher,
  type SendResult,
} from '@platform/email';
import { decryptJson, signBookingLink } from '@platform/secrets';
import { ulid } from 'ulid';
import { sendSms } from './channels/sms';
import { RetryLater } from './dispatch';

export type CampaignJob = Extract<NotificationJob, { type: 'campaign.send' }>;

/** Clients per queue message: one email request plus up to this many texts stays well inside Workers' limits. */
export const CAMPAIGN_BATCH = 25;

export interface CampaignDeps {
  db: Database;
  encryptionKey: string;
  email: EmailSettings | null;
  clientPortalUrl?: string;
  /** The API's public address, for the "stop these emails" link. */
  apiPublicUrl?: string;
  fetcher?: Fetcher;
  nowMs?: number;
}

/** The private link that turns offers off for one client. */
export const unsubscribeUrl = async (
  apiBase: string,
  tenantId: string,
  clientId: string,
  key: string,
) =>
  `${apiBase.replace(/\/+$/, '')}/v1/unsubscribe?tenant=${encodeURIComponent(tenantId)}&client=${encodeURIComponent(clientId)}&key=${await signBookingLink(`unsubscribe:${clientId}`, key)}`;

/**
 * Sends one batch of a campaign and returns the job for the next batch, or null when done.
 * Each client and channel is sent at most once, so a retried batch never double-sends.
 */
export const sendCampaignBatch = async (
  job: CampaignJob,
  deps: CampaignDeps,
): Promise<CampaignJob | null> => {
  const { db } = deps;
  const campaign = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.tenantId, job.tenantId), eq(campaigns.id, job.campaignId)))
    .get();
  if (!campaign || campaign.status !== 'sending') return null;

  const tenant = await db
    .select({
      name: tenants.name,
      slug: tenants.slug,
      country: tenants.country,
      currency: tenants.currency,
      branding: tenants.branding,
      profile: tenants.profile,
      timeZone: branches.timezone,
    })
    .from(tenants)
    .innerJoin(branches, and(eq(branches.tenantId, tenants.id), eq(branches.isDefault, true)))
    .where(eq(tenants.id, job.tenantId))
    .get();
  if (!tenant) return null;

  const look = currentBranding(brandingSchema.catch(defaultBranding).parse(tenant.branding));
  const info = businessProfileSchema.catch(businessProfileSchema.parse({})).parse(tenant.profile);
  const brand = { name: tenant.name, color: look.primaryColor, logoUrl: look.logoUrl };
  const country = tenant.country as Country;

  const promotion = campaign.promotionId
    ? await db
        .select()
        .from(promotions)
        .where(and(eq(promotions.tenantId, job.tenantId), eq(promotions.id, campaign.promotionId)))
        .get()
    : undefined;
  const promo = promotion
    ? {
        code: promotion.code,
        offer: offerText(promotion, tenant.currency, country),
        until: promotion.endsAt ? untilText(promotion.endsAt, tenant.timeZone, country) : null,
      }
    : null;
  // A branch's campaign links to that branch's booking page and texts from its own sender.
  const branch = campaign.branchId
    ? await db
        .select({ id: branches.id, smsFrom: branches.smsFrom })
        .from(branches)
        .where(and(eq(branches.tenantId, job.tenantId), eq(branches.id, campaign.branchId)))
        .get()
    : undefined;
  const bookUrl = deps.clientPortalUrl
    ? `${clientPortalUrl(deps.clientPortalUrl, tenant.slug)}${branch ? `?branch=${branch.id}` : ''}`
    : null;

  const wantsEmail = campaign.channels.includes('email') && deps.email !== null;
  const tenantSms = campaign.channels.includes('sms') ? await smsConfig(deps, job.tenantId) : null;
  const sms = tenantSms && branch?.smsFrom ? { ...tenantSms, from: branch.smsFrom } : tenantSms;

  const nowMs = deps.nowMs ?? campaign.createdAt;
  const batch = await db
    .select({ id: clients.id, name: clients.name, email: clients.email, phone: clients.phone })
    .from(clients)
    .where(
      and(
        campaignAudienceWhere(job.tenantId, campaign.audience, nowMs, 90, campaign.branchId),
        job.cursor ? gt(clients.id, job.cursor) : undefined,
      ),
    )
    .orderBy(asc(clients.id))
    .limit(CAMPAIGN_BATCH)
    .all();

  const template = `campaign:${campaign.id}`;
  const done = new Set(
    (
      await db
        .select({ channel: notifications.channel, recipient: notifications.recipient })
        .from(notifications)
        .where(
          and(
            eq(notifications.tenantId, job.tenantId),
            eq(notifications.template, template),
            eq(notifications.status, 'sent'),
          ),
        )
        .all()
    ).map((row) => `${row.channel}:${row.recipient}`),
  );

  let sent = 0;
  let failed = 0;
  const record = async (channel: 'email' | 'sms', recipient: string, result: SendResult) => {
    if (result.ok) sent += 1;
    else failed += 1;
    await db.insert(notifications).values({
      id: ulid(),
      tenantId: job.tenantId,
      appointmentId: null,
      channel,
      template,
      recipient,
      status: result.ok ? 'sent' : 'failed',
      providerRef: result.ok ? result.providerRef : null,
      error: result.ok ? null : result.error,
    });
  };

  if (wantsEmail && deps.email) {
    const emails: { to: string; message: EmailMessage }[] = [];
    for (const client of batch) {
      if (!isEmailAddress(client.email) || done.has(`email:${client.email}`)) continue;
      const stop = deps.apiPublicUrl
        ? await unsubscribeUrl(deps.apiPublicUrl, job.tenantId, client.id, deps.encryptionKey)
        : null;
      const rendered = campaignEmail({
        brand,
        subject: campaign.subject,
        message: campaign.message,
        clientName: client.name,
        promo,
        bookUrl,
        unsubscribeUrl: stop,
        address: info.address,
      });
      emails.push({
        to: client.email,
        message: {
          to: client.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          fromName: tenant.name,
          replyTo: info.email,
          ...(stop
            ? {
                headers: {
                  'List-Unsubscribe': `<${stop}>`,
                  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
              }
            : {}),
        },
      });
    }
    if (emails.length > 0) {
      const results = await sendEmailBatch(
        deps.email,
        emails.map((e) => e.message),
        deps.fetcher,
      );
      if (results.some((r) => !r.ok && r.retryable)) throw new RetryLater('Email batch refused');
      for (const [i, e] of emails.entries()) {
        const result = results[i];
        if (result) await record('email', e.to, result);
      }
    }
  }

  if (sms) {
    const body = campaignSms({
      businessName: tenant.name,
      subject: campaign.subject,
      promo,
      bookUrl,
    });
    let retry = false;
    for (const client of batch) {
      if (done.has(`sms:${client.phone}`)) continue;
      const result = await sendSms(sms, client.phone, body, deps.fetcher);
      if (!result.ok && result.retryable) {
        retry = true;
        continue;
      }
      await record('sms', client.phone, result);
    }
    if (retry) {
      await addCounts(db, campaign.id, sent, failed);
      throw new RetryLater('SMS provider busy');
    }
  }

  await addCounts(db, campaign.id, sent, failed);

  const last = batch.at(-1);
  if (batch.length < CAMPAIGN_BATCH || !last) {
    await db
      .update(campaigns)
      .set({ status: 'sent', finishedAt: Date.now() })
      .where(eq(campaigns.id, campaign.id));
    return null;
  }
  return { ...job, cursor: last.id };
};

const addCounts = async (db: Database, id: string, sent: number, failed: number) => {
  if (sent === 0 && failed === 0) return;
  await db
    .update(campaigns)
    .set({
      sentCount: sql`${campaigns.sentCount} + ${sent}`,
      failedCount: sql`${campaigns.failedCount} + ${failed}`,
    })
    .where(eq(campaigns.id, id));
};

const smsConfig = async (deps: CampaignDeps, tenantId: string): Promise<SmsConfig | null> => {
  const row = await deps.db
    .select({ config: tenantIntegrations.configEncrypted })
    .from(tenantIntegrations)
    .where(
      and(
        eq(tenantIntegrations.tenantId, tenantId),
        eq(tenantIntegrations.kind, 'sms'),
        eq(tenantIntegrations.status, 'active'),
      ),
    )
    .get();
  return row ? decryptJson<SmsConfig>(row.config, deps.encryptionKey) : null;
};
