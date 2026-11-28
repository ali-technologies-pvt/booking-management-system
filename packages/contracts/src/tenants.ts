import { z } from 'zod';
import {
  countrySchema,
  currencySchema,
  emailSchema,
  hexColorSchema,
  idSchema,
  slugSchema,
  timezoneSchema,
} from './common';

export const brandingSchema = z.object({
  primaryColor: hexColorSchema,
  accentColor: hexColorSchema,
  logoUrl: z.url().nullable(),
  tagline: z.string().max(140).nullable(),
});
export type Branding = z.infer<typeof brandingSchema>;

export const defaultBranding: Branding = {
  primaryColor: '#006AD7',
  accentColor: '#9AD9EA',
  logoUrl: null,
  tagline: null,
};

/** What a new business fills in on the sign-up page. */
export const signupInputSchema = z.object({
  businessName: z.string().trim().min(2).max(80),
  slug: slugSchema,
  country: countrySchema,
  timezone: timezoneSchema,
  ownerName: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: z.string().min(10, 'Use at least 10 characters').max(200),
});
export type SignupInput = z.infer<typeof signupInputSchema>;

/** Safe-to-show tenant details used by the public booking site. */
export const publicTenantSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  name: z.string(),
  country: countrySchema,
  currency: currencySchema,
  timezone: timezoneSchema,
  branding: brandingSchema,
  /** True when the business has connected a payment account, so clients can pay by card. */
  onlinePayments: z.boolean().default(false),
});
export type PublicTenant = z.infer<typeof publicTenantSchema>;

export const updateBrandingInputSchema = brandingSchema.partial();
export type UpdateBrandingInput = z.infer<typeof updateBrandingInputSchema>;

/** Booking rules each business can tune. */
export const tenantSettingsSchema = z.object({
  /** Clients cannot book a slot that starts sooner than this. */
  minNoticeMin: z
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 60),
  /** How far ahead clients can book. */
  bookingWindowDays: z.number().int().min(1).max(365),
  /** Clients can cancel or reschedule online until this many hours before the visit. */
  cancellationHours: z
    .number()
    .int()
    .min(0)
    .max(14 * 24),
});
export type TenantSettings = z.infer<typeof tenantSettingsSchema>;

export const defaultTenantSettings: TenantSettings = {
  minNoticeMin: 60,
  bookingWindowDays: 60,
  cancellationHours: 24,
};
