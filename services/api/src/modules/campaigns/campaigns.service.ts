import { and, count, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import {
  CAMPAIGNS_PER_DAY,
  type Campaign,
  type CampaignAudience,
  type CampaignAudienceCounts,
  type CampaignChannel,
} from '@platform/contracts';
import {
  campaignAudienceWhere,
  campaigns,
  clients,
  promotions,
  tenantIntegrations,
  type Database,
} from '@platform/db';

const DAY_MS = 86_400_000;
const looksLikeEmail = sql`${clients.email} like '%_@_%._%'`;

type Row = typeof campaigns.$inferSelect & { promotionCode: string | null };

export const toCampaign = (row: Row): Campaign => ({
  id: row.id,
  subject: row.subject,
  message: row.message,
  promotionCode: row.promotionCode,
  audience: row.audience,
  branchId: row.branchId,
  channels: row.channels,
  status: row.status,
  audienceSize: row.audienceSize,
  sentCount: row.sentCount,
  failedCount: row.failedCount,
  createdAt: new Date(row.createdAt).toISOString(),
  finishedAt: row.finishedAt === null ? null : new Date(row.finishedAt).toISOString(),
});

const selectCampaign = (db: Database) =>
  db
    .select({
      id: campaigns.id,
      tenantId: campaigns.tenantId,
      subject: campaigns.subject,
      message: campaigns.message,
      promotionId: campaigns.promotionId,
      audience: campaigns.audience,
      branchId: campaigns.branchId,
      channels: campaigns.channels,
      status: campaigns.status,
      audienceSize: campaigns.audienceSize,
      sentCount: campaigns.sentCount,
      failedCount: campaigns.failedCount,
      createdBy: campaigns.createdBy,
      createdAt: campaigns.createdAt,
      finishedAt: campaigns.finishedAt,
      promotionCode: promotions.code,
    })
    .from(campaigns)
    .leftJoin(promotions, eq(promotions.id, campaigns.promotionId));

export const listCampaigns = async (
  db: Database,
  tenantId: string,
  branchIds: string[] | null = null,
): Promise<Campaign[]> =>
  (
    await selectCampaign(db)
      .where(
        and(
          eq(campaigns.tenantId, tenantId),
          branchIds
            ? branchIds.length
              ? inArray(campaigns.branchId, branchIds)
              : sql`0`
            : undefined,
        ),
      )
      .orderBy(desc(campaigns.createdAt))
      .limit(50)
      .all()
  ).map(toCampaign);

export const findCampaign = async (db: Database, tenantId: string, id: string) => {
  const row = await selectCampaign(db)
    .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id)))
    .get();
  return row ? toCampaign(row) : null;
};

export const smsReady = async (db: Database, tenantId: string) =>
  Boolean(
    await db
      .select({ id: tenantIntegrations.id })
      .from(tenantIntegrations)
      .where(
        and(
          eq(tenantIntegrations.tenantId, tenantId),
          eq(tenantIntegrations.kind, 'sms'),
          eq(tenantIntegrations.status, 'active'),
        ),
      )
      .get(),
  );

/** How many clients one audience reaches by email (with an address) and by text (everyone). */
const reach = async (
  db: Database,
  tenantId: string,
  audience: CampaignAudience,
  nowMs: number,
  branchId: string | null = null,
) => {
  const row = await db
    .select({
      email: sql<number>`coalesce(sum(case when ${looksLikeEmail} then 1 else 0 end), 0)`,
      sms: count(),
    })
    .from(clients)
    .where(campaignAudienceWhere(tenantId, audience, nowMs, 90, branchId))
    .get();
  return { email: Number(row?.email ?? 0), sms: Number(row?.sms ?? 0) };
};

export const sentToday = async (db: Database, tenantId: string, nowMs: number) => {
  const row = await db
    .select({ n: count() })
    .from(campaigns)
    .where(and(eq(campaigns.tenantId, tenantId), gte(campaigns.createdAt, nowMs - DAY_MS)))
    .get();
  return row?.n ?? 0;
};

export const audienceCounts = async (
  db: Database,
  tenantId: string,
  nowMs = Date.now(),
  branchId: string | null = null,
): Promise<Omit<CampaignAudienceCounts, 'emailReady'>> => {
  const [all, recent, lapsed, notAgreed, ready, today] = await Promise.all([
    reach(db, tenantId, 'all', nowMs, branchId),
    reach(db, tenantId, 'recent', nowMs, branchId),
    reach(db, tenantId, 'lapsed', nowMs, branchId),
    db
      .select({ n: count() })
      .from(clients)
      .where(and(eq(clients.tenantId, tenantId), eq(clients.marketingConsent, false)))
      .get(),
    smsReady(db, tenantId),
    sentToday(db, tenantId, nowMs),
  ]);
  return {
    all,
    recent,
    lapsed,
    notAgreed: notAgreed?.n ?? 0,
    smsReady: ready,
    remainingToday: Math.max(0, CAMPAIGNS_PER_DAY - today),
  };
};

/** How many different clients the chosen channels reach in this audience. */
export const reachFor = async (
  db: Database,
  tenantId: string,
  audience: CampaignAudience,
  channels: CampaignChannel[],
  nowMs: number,
  branchId: string | null = null,
): Promise<number> => {
  const counts = await reach(db, tenantId, audience, nowMs, branchId);
  return channels.includes('sms') ? counts.sms : counts.email;
};

export const promotionInTenant = async (db: Database, tenantId: string, id: string) =>
  db
    .select()
    .from(promotions)
    .where(and(eq(promotions.tenantId, tenantId), eq(promotions.id, id), isNotNull(promotions.id)))
    .get();
