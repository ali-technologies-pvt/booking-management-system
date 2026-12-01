import { z } from 'zod';
import { roleSchema } from './auth';
import {
  countrySchema,
  currencySchema,
  emailSchema,
  idSchema,
  instantSchema,
  slugSchema,
  timezoneSchema,
} from './common';

/**
 * The Super Admin control panel: plans and subscriptions, billing, business accounts and
 * their users, impersonation, platform settings, the audit log and support.
 */

/* -------------------------------------------------------------------------- */
/* Plans                                                                      */
/* -------------------------------------------------------------------------- */

export const planFeatureKeys = [
  'onlinePayments',
  'whatsapp',
  'sms',
  'promoCodes',
  'reports',
  'teamNotifications',
] as const;
export type PlanFeature = (typeof planFeatureKeys)[number];

export const planFeatureLabels: Record<PlanFeature, string> = {
  onlinePayments: 'Online payments',
  whatsapp: 'WhatsApp messages',
  sms: 'SMS messages',
  promoCodes: 'Promo codes',
  reports: 'Reports',
  teamNotifications: 'Booking alerts on team devices',
};

export const planFeaturesSchema = z.object({
  onlinePayments: z.boolean(),
  whatsapp: z.boolean(),
  sms: z.boolean(),
  promoCodes: z.boolean(),
  reports: z.boolean(),
  teamNotifications: z.boolean(),
});
export type PlanFeatures = z.infer<typeof planFeaturesSchema>;

/** Everything switched on: used when a business has no plan yet, so nothing breaks. */
export const allFeatures: PlanFeatures = {
  onlinePayments: true,
  whatsapp: true,
  sms: true,
  promoCodes: true,
  reports: true,
  teamNotifications: true,
};

const minor = z.number().int().nonnegative().max(1_000_000_000);
const limit = z.number().int().positive().max(1_000_000).nullable();

export const planInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,30}$/, 'Use letters, numbers and dashes'),
  name: z.string().trim().min(2).max(40),
  description: z.string().trim().max(200).nullable().default(null),
  priceUsdMinor: minor,
  priceGbpMinor: minor,
  pricePkrMinor: minor,
  maxStaff: limit,
  maxBookingsPerMonth: limit,
  /** Locations the business can run. Null means no limit. */
  maxBranches: limit.default(null),
  features: planFeaturesSchema,
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(0),
});
export type PlanInput = z.infer<typeof planInputSchema>;

export const planSchema = planInputSchema.extend({
  id: idSchema,
  /** Businesses currently on this plan (any status but cancelled). */
  businesses: z.number().int(),
});
export type Plan = z.infer<typeof planSchema>;

export const planPrice = (
  plan: Pick<Plan, 'priceUsdMinor' | 'priceGbpMinor' | 'pricePkrMinor'>,
  currency: 'USD' | 'GBP' | 'PKR',
) =>
  currency === 'USD'
    ? plan.priceUsdMinor
    : currency === 'GBP'
      ? plan.priceGbpMinor
      : plan.pricePkrMinor;

/* -------------------------------------------------------------------------- */
/* Subscriptions and billing                                                  */
/* -------------------------------------------------------------------------- */

export const subscriptionStatusSchema = z.enum(['trialing', 'active', 'past_due', 'cancelled']);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const subscriptionSchema = z.object({
  planId: idSchema,
  planName: z.string(),
  status: subscriptionStatusSchema,
  trialEndsAt: instantSchema.nullable(),
  paidUntil: instantSchema.nullable(),
  note: z.string().nullable(),
  /** Monthly price in the business's own currency. */
  priceMinor: z.number().int(),
  currency: currencySchema,
});
export type Subscription = z.infer<typeof subscriptionSchema>;

export const subscriptionInputSchema = z.object({
  planId: idSchema,
  status: subscriptionStatusSchema,
  trialEndsAt: instantSchema.nullable(),
  paidUntil: instantSchema.nullable(),
  note: z.string().trim().max(300).nullable().default(null),
});
export type SubscriptionInput = z.infer<typeof subscriptionInputSchema>;

export const billingMethodSchema = z.enum([
  'bank_transfer',
  'card',
  'cash',
  'stripe',
  'payfast',
  'other',
]);
export const billingMethodLabels: Record<z.infer<typeof billingMethodSchema>, string> = {
  bank_transfer: 'Bank transfer',
  card: 'Card',
  cash: 'Cash',
  stripe: 'Stripe',
  payfast: 'PayFast',
  other: 'Other',
};

export const recordPaymentInputSchema = z.object({
  amountMinor: z.number().int().positive().max(1_000_000_000),
  method: billingMethodSchema,
  reference: z.string().trim().max(80).nullable().default(null),
  /** How many months this pays for; moves "paid until" forward and marks the plan active. */
  months: z.number().int().min(1).max(36).default(1),
  paidAt: instantSchema,
  note: z.string().trim().max(300).nullable().default(null),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentInputSchema>;

export const subscriptionPaymentSchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  tenantName: z.string(),
  amountMinor: z.number().int(),
  currency: currencySchema,
  method: billingMethodSchema,
  reference: z.string().nullable(),
  months: z.number().int(),
  paidAt: instantSchema,
  note: z.string().nullable(),
  recordedBy: z.string().nullable(),
});
export type SubscriptionPayment = z.infer<typeof subscriptionPaymentSchema>;

export const billingOverviewSchema = z.object({
  /** Monthly recurring revenue from active subscriptions, per currency. */
  mrr: z.record(currencySchema, z.number().int()),
  counts: z.record(subscriptionStatusSchema, z.number().int()),
  /** Trials ending in the next 7 days. */
  trialsEndingSoon: z.number().int(),
  /** Active plans whose paid period ended: due for renewal. */
  overdue: z.number().int(),
  /** Payments received per month for the last 6 months, per currency. */
  monthly: z.array(
    z.object({ month: z.string(), totals: z.record(currencySchema, z.number().int()) }),
  ),
  recent: z.array(subscriptionPaymentSchema),
});
export type BillingOverview = z.infer<typeof billingOverviewSchema>;

/* -------------------------------------------------------------------------- */
/* Business accounts                                                          */
/* -------------------------------------------------------------------------- */

export const createTenantInputSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  slug: slugSchema,
  country: countrySchema,
  timezone: timezoneSchema,
  ownerName: z.string().trim().min(2).max(80),
  ownerEmail: emailSchema,
  planId: idSchema.nullable().default(null),
  /** 0 starts the plan straight away; otherwise a free trial of this many days. */
  trialDays: z.number().int().min(0).max(90).default(14),
});
export type CreateTenantInput = z.infer<typeof createTenantInputSchema>;

export const updateTenantInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
});
export type UpdateTenantInput = z.infer<typeof updateTenantInputSchema>;

/** A one-time password the platform team hands to the person. Shown once, never stored. */
export const temporaryPasswordSchema = z.object({ temporaryPassword: z.string() });
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;

export const tenantUserSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  lastLoginAt: instantSchema.nullable(),
  joinedAt: instantSchema,
});
export type TenantUser = z.infer<typeof tenantUserSchema>;

export const addTenantUserInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  role: roleSchema,
});
export type AddTenantUserInput = z.infer<typeof addTenantUserInputSchema>;

export const changeRoleInputSchema = z.object({ role: roleSchema });

/** Signing in to a business as its owner, for support. Short-lived and always audited. */
export const impersonateInputSchema = z.object({
  reason: z.string().trim().min(3, 'Say why you need to sign in').max(200),
});
export type ImpersonateInput = z.infer<typeof impersonateInputSchema>;

/* -------------------------------------------------------------------------- */
/* Platform settings, audit and team                                          */
/* -------------------------------------------------------------------------- */

export const platformSettingsSchema = z.object({
  /** When off, the public sign-up page refuses new businesses (create them here instead). */
  signupOpen: z.boolean(),
  defaultPlanId: idSchema.nullable(),
  trialDays: z.number().int().min(0).max(90),
  supportEmail: emailSchema.nullable(),
  /** Shown at the top of every Business Portal while set. */
  announcement: z.string().trim().max(200).nullable(),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

/** Whether client emails can go out, and how they have been doing over the last 7 days. */
export const platformEmailStatusSchema = z.object({
  configured: z.boolean(),
  /** Which service sends the emails. */
  provider: z.enum(['resend', 'brevo']).nullable(),
  /** The sender address clients see (with each business's name in front). */
  from: z.string().nullable(),
  sent7d: z.number().int(),
  failed7d: z.number().int(),
  lastError: z.string().nullable(),
  /** Resend tells us about bounces and spam reports (the webhook is set up). */
  bounceTracking: z.boolean(),
  /** Addresses that are never emailed again because they bounced or reported spam. */
  suppressedCount: z.number().int(),
});
export type PlatformEmailStatus = z.infer<typeof platformEmailStatusSchema>;

export const emailSuppressionSchema = z.object({
  email: z.string(),
  reason: z.enum(['bounced', 'complained']),
  detail: z.string().nullable(),
  createdAt: z.number().int(),
});
export type EmailSuppression = z.infer<typeof emailSuppressionSchema>;

export const platformEmailTestInputSchema = z.object({ to: emailSchema });
export type PlatformEmailTestInput = z.infer<typeof platformEmailTestInputSchema>;

export const defaultPlatformSettings: PlatformSettings = {
  signupOpen: true,
  defaultPlanId: null,
  trialDays: 14,
  supportEmail: null,
  announcement: null,
};

export const auditQuerySchema = z.object({
  tenantId: idSchema.optional(),
  action: z.string().trim().max(60).optional(),
  before: instantSchema.optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const auditEntrySchema = z.object({
  id: idSchema,
  at: instantSchema,
  action: z.string(),
  tenantId: z.string().nullable(),
  tenantName: z.string().nullable(),
  actorName: z.string().nullable(),
  entity: z.string(),
  entityId: z.string().nullable(),
  note: z.string().nullable(),
  ip: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

export const platformAdminSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  createdAt: instantSchema,
});
export type PlatformAdmin = z.infer<typeof platformAdminSchema>;

export const addPlatformAdminInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
});
export type AddPlatformAdminInput = z.infer<typeof addPlatformAdminInputSchema>;

/* -------------------------------------------------------------------------- */
/* Support                                                                    */
/* -------------------------------------------------------------------------- */

export const ticketStatusSchema = z.enum(['open', 'waiting', 'closed']);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;
export const ticketPrioritySchema = z.enum(['low', 'normal', 'high']);

export const ticketSummarySchema = z.object({
  id: idSchema,
  tenantId: idSchema,
  tenantName: z.string(),
  subject: z.string(),
  status: ticketStatusSchema,
  priority: ticketPrioritySchema,
  createdByName: z.string(),
  createdAt: instantSchema,
  updatedAt: instantSchema,
  lastMessage: z.string(),
  /** Who wrote last: the business is waiting on the platform when this is 'business'. */
  lastAuthor: z.enum(['business', 'platform']),
});
export type TicketSummary = z.infer<typeof ticketSummarySchema>;

export const ticketMessageSchema = z.object({
  id: idSchema,
  author: z.enum(['business', 'platform']),
  authorName: z.string(),
  body: z.string(),
  createdAt: instantSchema,
});
export type TicketMessage = z.infer<typeof ticketMessageSchema>;

export const ticketSchema = ticketSummarySchema.extend({ messages: z.array(ticketMessageSchema) });
export type Ticket = z.infer<typeof ticketSchema>;

export const newTicketInputSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  body: z.string().trim().min(3).max(4000),
  priority: ticketPrioritySchema.default('normal'),
});
export type NewTicketInput = z.infer<typeof newTicketInputSchema>;

export const ticketReplyInputSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  /** Platform only: set the status in the same step (e.g. reply and close). */
  status: ticketStatusSchema.optional(),
});
export type TicketReplyInput = z.infer<typeof ticketReplyInputSchema>;

/* -------------------------------------------------------------------------- */
/* What a business sees about its own plan                                    */
/* -------------------------------------------------------------------------- */

export const myPlanSchema = z.object({
  subscription: subscriptionSchema.nullable(),
  features: planFeaturesSchema,
  limits: z.object({
    maxStaff: z.number().nullable(),
    maxBookingsPerMonth: z.number().nullable(),
    maxBranches: z.number().nullable().default(null),
  }),
  usage: z.object({
    staff: z.number().int(),
    bookingsThisMonth: z.number().int(),
    branches: z.number().int().default(1),
  }),
  announcement: z.string().nullable(),
  supportEmail: z.string().nullable(),
  /** True while a platform admin is signed in as this business. */
  impersonated: z.boolean(),
});
export type MyPlan = z.infer<typeof myPlanSchema>;
