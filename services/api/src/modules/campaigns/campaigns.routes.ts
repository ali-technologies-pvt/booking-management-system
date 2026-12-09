import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import {
  CAMPAIGNS_PER_DAY,
  businessProfileSchema,
  campaignInputSchema,
  campaignTestInputSchema,
  clientPortalUrl,
  type Country,
} from '@platform/contracts';
import { branches, campaigns, clients, tenants, type Database } from '@platform/db';
import {
  campaignEmail,
  emailSettingsFromEnv,
  offerText,
  sendEmail,
  untilText,
} from '@platform/email';
import { verifyBookingLink } from '@platform/secrets';
import type { AppEnv } from '../../env';
import { requireFeature } from '../console/entitlements';
import {
  assertBranchAccess,
  branchScope,
  requireAuth,
  requirePermission,
} from '../../middleware/auth';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse, readJson } from '../../lib/validate';
import {
  audienceCounts,
  findCampaign,
  listCampaigns,
  promotionInTenant,
  reachFor,
  sentToday,
  smsReady,
} from './campaigns.service';

const businessDetails = async (db: Database, tenantId: string) => {
  const row = await db
    .select({ profile: tenants.profile, timeZone: branches.timezone })
    .from(tenants)
    .innerJoin(branches, and(eq(branches.tenantId, tenants.id), eq(branches.isDefault, true)))
    .where(eq(tenants.id, tenantId))
    .get();
  return {
    profile: businessProfileSchema.catch(businessProfileSchema.parse({})).parse(row?.profile),
    timeZone: row?.timeZone ?? 'UTC',
  };
};

/** Offers and announcements to clients who agreed to hear from the business. */
const campaignBranch = (c: {
  var: { branchId: string | null; auth: { branchIds?: string[] | null } };
}) => c.var.branchId ?? c.var.auth.branchIds?.[0] ?? null;

export const campaignRoutes = new Hono<AppEnv>()
  .use('/campaigns/*', requireAuth, requirePermission('manageCatalog'))
  .use('/campaigns', requireAuth, requirePermission('manageCatalog'))
  .get('/campaigns', async (c) =>
    c.json({ data: await listCampaigns(c.var.db, c.var.auth.tenantId, branchScope(c)) }),
  )
  .get('/campaigns/audience', async (c) =>
    c.json({
      data: {
        ...(await audienceCounts(c.var.db, c.var.auth.tenantId, Date.now(), campaignBranch(c))),
        emailReady: emailSettingsFromEnv(c.env) !== null,
      },
    }),
  )
  .post('/campaigns', requireFeature('promoCodes'), async (c) => {
    const input = parse(campaignInputSchema, await readJson(c.req.raw));
    const { db } = c.var;
    const tenantId = c.var.auth.tenantId;
    const now = Date.now();

    if ((await sentToday(db, tenantId, now)) >= CAMPAIGNS_PER_DAY) {
      throw new AppError(
        'RATE_LIMITED',
        `You can send ${CAMPAIGNS_PER_DAY} campaigns a day. Try again tomorrow.`,
      );
    }
    if (input.channels.includes('sms') && !(await smsReady(db, tenantId))) {
      throw new AppError('VALIDATION_FAILED', 'SMS is not set up for your business yet', {
        fields: [{ path: 'channels', message: 'SMS is not set up yet' }],
      });
    }
    if (input.promotionId && !(await promotionInTenant(db, tenantId, input.promotionId))) {
      throw notFound('Promo code');
    }
    // One branch's clients: the one chosen, else the one picked in the switcher. People limited
    // to some branches can only write to their own branches' clients.
    const branchId = input.branchId ?? c.var.branchId;
    if (branchId) assertBranchAccess(c, branchId);
    else if (c.var.auth.branchIds) {
      throw new AppError('FORBIDDEN', 'Pick one of your branches to send to');
    }
    const size = await reachFor(db, tenantId, input.audience, input.channels, now, branchId);
    if (size === 0) {
      throw new AppError('VALIDATION_FAILED', 'Nobody in this group has agreed to get offers yet', {
        fields: [{ path: 'audience', message: 'Nobody to send to' }],
      });
    }

    const id = newId();
    await db.insert(campaigns).values({
      id,
      tenantId,
      subject: input.subject,
      message: input.message,
      promotionId: input.promotionId,
      audience: input.audience,
      branchId,
      channels: input.channels,
      audienceSize: size,
      createdBy: c.var.auth.userId,
      createdAt: now,
    });
    await c.env.NOTIFICATIONS.send({
      type: 'campaign.send',
      tenantId,
      campaignId: id,
      cursor: null,
    });
    return c.json({ data: await findCampaign(db, tenantId, id) }, 201);
  })
  .post('/campaigns/test', async (c) => {
    const input = parse(campaignTestInputSchema, await readJson(c.req.raw));
    const settings = emailSettingsFromEnv(c.env);
    if (!settings) {
      throw new AppError('VALIDATION_FAILED', 'Email is not switched on for the platform yet');
    }
    const tenant = c.var.tenant;
    const { profile, timeZone } = await businessDetails(c.var.db, tenant.id);
    const promotion = input.promotionId
      ? await promotionInTenant(c.var.db, tenant.id, input.promotionId)
      : undefined;
    const country = tenant.country as Country;
    const email = campaignEmail({
      brand: {
        name: tenant.name,
        color: tenant.branding.primaryColor,
        logoUrl: tenant.branding.logoUrl,
      },
      subject: input.subject,
      message: input.message,
      clientName: null,
      promo: promotion
        ? {
            code: promotion.code,
            offer: offerText(promotion, tenant.currency, country),
            until: promotion.endsAt ? untilText(promotion.endsAt, timeZone, country) : null,
          }
        : null,
      bookUrl: clientPortalUrl(c.env.CLIENT_PORTAL_URL, tenant.slug),
      address: profile.address,
    });
    const result = await sendEmail(settings, {
      to: input.to,
      ...email,
      subject: `Test: ${email.subject}`,
      fromName: tenant.name,
    });
    if (!result.ok)
      throw new AppError('VALIDATION_FAILED', `The email was refused: ${result.error}`);
    return c.json({ data: { ok: true } });
  });

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;background:#f6f2ea;font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#1b1a1f;display:grid;place-items:center;min-height:100vh;padding:16px;box-sizing:border-box}
main{background:#fff;border-radius:20px;padding:32px;max-width:420px;width:100%;box-sizing:border-box}h1{font-size:24px;margin:0 0 8px}p{color:#8b8174;line-height:1.5;margin:0 0 20px}
button{background:#1f5a48;color:#fff;border:0;border-radius:12px;padding:13px 22px;font-size:15px;font-weight:700;cursor:pointer}</style></head><body><main>${body}</main></body></html>`;

const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const unsubscribeTarget = async (env: AppEnv['Bindings'], db: Database, url: URL) => {
  const tenantId = url.searchParams.get('tenant') ?? '';
  const clientId = url.searchParams.get('client') ?? '';
  const key = url.searchParams.get('key') ?? '';
  if (!tenantId || !clientId || !key) return null;
  if (!(await verifyBookingLink(`unsubscribe:${clientId}`, key, env.ENCRYPTION_KEY))) return null;
  const row = await db
    .select({ name: tenants.name })
    .from(clients)
    .innerJoin(tenants, eq(tenants.id, clients.tenantId))
    .where(and(eq(clients.tenantId, tenantId), eq(clients.id, clientId)))
    .get();
  return row ? { tenantId, clientId, business: row.name } : null;
};

/**
 * "Stop these emails". Opening the link shows a button (mail scanners open links on their
 * own), and the button, or a mail app's one-click unsubscribe, turns offers off.
 */
export const unsubscribeRoutes = new Hono<AppEnv>()
  .get('/unsubscribe', async (c) => {
    const target = await unsubscribeTarget(c.env, c.var.db, new URL(c.req.url));
    if (!target) {
      return c.html(
        page(
          'Link not valid',
          '<h1>This link is not valid</h1><p>Please use the link from your latest email.</p>',
        ),
        400,
      );
    }
    return c.html(
      page(
        'Stop offers',
        `<h1>Stop offers from ${esc(target.business)}?</h1><p>You will still get messages about your own bookings.</p><form method="post"><button type="submit">Yes, stop offers</button></form>`,
      ),
    );
  })
  .post('/unsubscribe', async (c) => {
    const target = await unsubscribeTarget(c.env, c.var.db, new URL(c.req.url));
    if (!target) return c.html(page('Link not valid', '<h1>This link is not valid</h1>'), 400);
    await c.var.db
      .update(clients)
      .set({ marketingConsent: false, updatedAt: Date.now() })
      .where(and(eq(clients.tenantId, target.tenantId), eq(clients.id, target.clientId)));
    return c.html(
      page(
        'Offers stopped',
        `<h1>Done</h1><p>${esc(target.business)} won’t send you offers any more. You will still get messages about your bookings.</p>`,
      ),
    );
  });
