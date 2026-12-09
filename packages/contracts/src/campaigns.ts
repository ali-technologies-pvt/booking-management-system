import { z } from 'zod';
import { emailSchema, idSchema, instantSchema } from './common';

/**
 * Offers and announcements a business sends to its clients. Only clients who agreed to hear
 * about offers get them, and every message carries a way to stop.
 */

/** all: everyone who agreed. recent: visited or booked in the last 90 days. lapsed: not since. */
export const campaignAudienceSchema = z.enum(['all', 'recent', 'lapsed']);
export type CampaignAudience = z.infer<typeof campaignAudienceSchema>;

export const campaignChannelSchema = z.enum(['email', 'sms']);
export type CampaignChannel = z.infer<typeof campaignChannelSchema>;

/** Clients count as "recent" when their last visit is within this many days. */
export const RECENT_DAYS = 90;

export const campaignInputSchema = z.object({
  subject: z.string().trim().min(3, 'Add a headline').max(120),
  message: z.string().trim().min(10, 'Write a few words for your clients').max(1500),
  promotionId: idSchema.nullable().default(null),
  audience: campaignAudienceSchema,
  /** Only clients of one branch. Null sends to every branch's clients. */
  branchId: idSchema.nullable().default(null),
  channels: z
    .array(campaignChannelSchema)
    .min(1, 'Pick at least one way to send it')
    .transform((list) => [...new Set(list)]),
});
export type CampaignInput = z.input<typeof campaignInputSchema>;

export const campaignSchema = z.object({
  id: idSchema,
  subject: z.string(),
  message: z.string(),
  promotionCode: z.string().nullable(),
  audience: campaignAudienceSchema,
  branchId: idSchema.nullable().default(null),
  channels: z.array(campaignChannelSchema),
  status: z.enum(['sending', 'sent', 'failed']),
  audienceSize: z.number().int(),
  sentCount: z.number().int(),
  failedCount: z.number().int(),
  createdAt: instantSchema,
  finishedAt: instantSchema.nullable(),
});
export type Campaign = z.infer<typeof campaignSchema>;

const reach = z.object({ email: z.number().int(), sms: z.number().int() });

/** How many clients each audience reaches, per channel, before anything is sent. */
export const campaignAudienceCountsSchema = z.object({
  all: reach,
  recent: reach,
  lapsed: reach,
  /** Clients on file who have not agreed to offers (they are never messaged). */
  notAgreed: z.number().int(),
  /** SMS needs the business's own SMS sender to be live. */
  smsReady: z.boolean(),
  /** Email needs the platform's email service (Resend) to be switched on. */
  emailReady: z.boolean(),
  /** Campaigns left today (a few a day keeps clients from feeling spammed). */
  remainingToday: z.number().int(),
});
export type CampaignAudienceCounts = z.infer<typeof campaignAudienceCountsSchema>;

/** Sends one copy of a draft to the owner, to see it in a real inbox first. */
export const campaignTestInputSchema = campaignInputSchema.extend({ to: emailSchema });
export type CampaignTestInput = z.input<typeof campaignTestInputSchema>;

export const CAMPAIGNS_PER_DAY = 3;
