import { z } from 'zod';
import { mediaSchema } from './catalog';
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
  primaryColor: '#1f5a48',
  accentColor: '#d8bf8f',
  logoUrl: null,
  tagline: null,
};

/**
 * The first platform palette was bright blue and sky. Businesses that never picked their own
 * colours still have those saved, so they move to the current premium defaults automatically.
 * A business that chose its own colours keeps them.
 */
const retiredDefaults: Record<string, string> = {
  '#006AD7': defaultBranding.primaryColor,
  '#9AD9EA': defaultBranding.accentColor,
};
export const currentBranding = (branding: Branding): Branding => ({
  ...branding,
  primaryColor: retiredDefaults[branding.primaryColor.toUpperCase()] ?? branding.primaryColor,
  accentColor: retiredDefaults[branding.accentColor.toUpperCase()] ?? branding.accentColor,
});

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
/** What the business shows on its public profile page. Every field is optional. */
export const businessProfileSchema = z.object({
  headline: z.string().trim().max(120).nullable().default(null),
  about: z.string().trim().max(2000).nullable().default(null),
  phone: z.string().trim().max(30).nullable().default(null),
  whatsapp: z.string().trim().max(30).nullable().default(null),
  email: z.email().trim().max(120).nullable().default(null),
  address: z.string().trim().max(240).nullable().default(null),
  mapUrl: z.url().max(500).nullable().default(null),
  instagram: z.string().trim().max(120).nullable().default(null),
  website: z.url().max(200).nullable().default(null),
  /** Short trust points shown on the profile, e.g. "Doctor-led", "CQC registered". */
  highlights: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
});
export type BusinessProfile = z.infer<typeof businessProfileSchema>;
export const emptyProfile: BusinessProfile = businessProfileSchema.parse({});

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
  /** Email the business when a client books or cancels online. Missing means on. */
  emailNewBookings: z.boolean().optional(),
});
export type TenantSettings = z.infer<typeof tenantSettingsSchema>;

export const defaultTenantSettings: TenantSettings = {
  minNoticeMin: 60,
  bookingWindowDays: 60,
  cancellationHours: 24,
};

/** Everything the public profile page shows, in one call. */
export const publicProfileSchema = z.object({
  profile: businessProfileSchema,
  /** Cover first, then the gallery. */
  gallery: z.array(mediaSchema),
  team: z.array(
    z.object({
      id: idSchema,
      displayName: z.string(),
      title: z.string().nullable(),
      bio: z.string().nullable(),
      photo: z.string().nullable().default(null),
    }),
  ),
  /** Opening hours per weekday (0 = Sunday), from when anyone on the team works. */
  hours: z.array(
    z.object({ weekday: z.number().int(), startMin: z.number().int(), endMin: z.number().int() }),
  ),
  /** Clients can cancel or move online until this many hours before the visit. */
  cancellationHours: z.number().int().min(0).default(24),
  /** Real totals for the trust row: visits booked (not cancelled) and distinct clients served. */
  stats: z
    .object({ visits: z.number().int().min(0), clients: z.number().int().min(0) })
    .default({ visits: 0, clients: 0 }),
});
export type PublicProfile = z.infer<typeof publicProfileSchema>;
