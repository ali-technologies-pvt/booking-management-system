import { z } from 'zod';
import { countrySchema, currencySchema, emailSchema, idSchema, instantSchema } from './common';

/**
 * The Super Admin Portal: the platform owner's view of every business. Platform admins are
 * separate from business staff and can never act inside a business's calendar.
 */

export const platformLoginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});
export type PlatformLoginInput = z.infer<typeof platformLoginInputSchema>;

export const platformSessionSchema = z.object({
  accessToken: z.string(),
  expiresAt: instantSchema,
  admin: z.object({ id: idSchema, name: z.string(), email: emailSchema }),
});
export type PlatformSession = z.infer<typeof platformSessionSchema>;

export const tenantStatusSchema = z.enum(['active', 'suspended']);
export type TenantStatus = z.infer<typeof tenantStatusSchema>;

export const platformStatsSchema = z.object({
  tenants: z.object({
    total: z.number(),
    active: z.number(),
    suspended: z.number(),
    newLast30Days: z.number(),
  }),
  tenantsByCountry: z.record(countrySchema, z.number()),
  bookings: z.object({ today: z.number(), last30Days: z.number(), upcoming: z.number() }),
  clients: z.number(),
});
export type PlatformStats = z.infer<typeof platformStatsSchema>;

export const tenantListQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: tenantStatusSchema.optional(),
  country: countrySchema.optional(),
});
export type TenantListQuery = z.infer<typeof tenantListQuerySchema>;

export const tenantSummarySchema = z.object({
  id: idSchema,
  slug: z.string(),
  name: z.string(),
  country: countrySchema,
  currency: currencySchema,
  timezone: z.string(),
  status: tenantStatusSchema,
  createdAt: instantSchema,
  owner: z.object({ name: z.string(), email: z.string() }).nullable(),
  staffCount: z.number(),
  bookingsLast30Days: z.number(),
  /** The plan the business is on; null for businesses made before plans existed. */
  plan: z
    .object({
      id: idSchema,
      name: z.string(),
      status: z.enum(['trialing', 'active', 'past_due', 'cancelled']),
      trialEndsAt: instantSchema.nullable(),
      paidUntil: instantSchema.nullable(),
    })
    .nullable(),
});
export type TenantSummary = z.infer<typeof tenantSummarySchema>;

export const tenantDetailSchema = tenantSummarySchema.extend({
  servicesCount: z.number(),
  clientsCount: z.number(),
  bookingsTotal: z.number(),
  lastBookingAt: instantSchema.nullable(),
  messaging: z.object({ whatsapp: z.boolean(), sms: z.boolean() }),
  history: z.array(
    z.object({
      action: z.string(),
      at: instantSchema,
      by: z.string().nullable(),
      note: z.string().nullable(),
    }),
  ),
});
export type TenantDetail = z.infer<typeof tenantDetailSchema>;

export const setTenantStatusInputSchema = z
  .object({
    status: tenantStatusSchema,
    /** Required when suspending, so the history says why. */
    reason: z.string().trim().max(300).nullable().default(null),
  })
  .refine(
    (input) => input.status === 'active' || (input.reason !== null && input.reason.length >= 3),
    {
      message: 'Say why the business is being suspended',
      path: ['reason'],
    },
  );
export type SetTenantStatusInput = z.infer<typeof setTenantStatusInputSchema>;
