import { z } from 'zod';
import {
  countrySchema,
  currencyByCountry,
  currencySchema,
  idSchema,
  timezoneSchema,
  type Country,
  type Currency,
} from './common';
import { workingHoursSchema } from './staff';

/**
 * Branches: one business with several locations, in different cities, states or countries.
 * Each branch has its own address, time zone, currency, hours, team, prices and tax, while
 * clients and their patient records are shared by the whole business.
 */

/** Which privacy rules apply to patient data at a branch. */
export const complianceSchema = z.enum(['hipaa', 'uk_gdpr', 'pk_pdpa', 'none']);
export type Compliance = z.infer<typeof complianceSchema>;

export const complianceByCountry: Record<Country, Compliance> = {
  US: 'hipaa',
  GB: 'uk_gdpr',
  PK: 'pk_pdpa',
};

export const complianceLabels: Record<Compliance, { name: string; detail: string }> = {
  hipaa: {
    name: 'HIPAA',
    detail:
      'US health privacy: only the people who treat a patient read their record, every read is logged, and reminders never show treatment details.',
  },
  uk_gdpr: {
    name: 'UK GDPR',
    detail:
      'UK data protection: health data is special category data. Consent is recorded and clients can ask for their data or for it to be deleted.',
  },
  pk_pdpa: {
    name: 'Pakistan PDPA',
    detail:
      'Pakistan personal data rules: consent is recorded, records stay confidential and only staff who need them can read them.',
  },
  none: {
    name: 'Standard',
    detail: 'Standard privacy: records are visible to clinical staff only.',
  },
};

/** Default tax per country, used to prefill a new branch. Clinics can change it. */
export const taxDefaults: Record<Country, { taxName: string; taxRateBps: number }> = {
  US: { taxName: 'Sales tax', taxRateBps: 0 },
  GB: { taxName: 'VAT', taxRateBps: 0 },
  PK: { taxName: 'Sales tax', taxRateBps: 0 },
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null)
    .nullable()
    .default(null);

export const branchInputSchema = z.object({
  name: z.string().trim().min(2, 'Give the branch a name').max(80),
  address: optionalText(240),
  city: optionalText(80),
  /** State, province or county. */
  region: optionalText(80),
  postalCode: optionalText(20),
  country: countrySchema,
  timezone: timezoneSchema,
  currency: currencySchema,
  phone: optionalText(30),
  email: z
    .union([z.email().trim().max(120), z.literal('')])
    .transform((v) => v || null)
    .nullable()
    .default(null),
  mapUrl: z
    .union([z.url().max(500), z.literal('')])
    .transform((v) => v || null)
    .nullable()
    .default(null),
  /** When the branch is open. Empty means it follows its team's hours. */
  openingHours: z
    .array(workingHoursSchema)
    .max(7 * 3)
    .default([]),
  /** At most this many visits at once (treatment rooms or chairs). 0 means no limit. */
  rooms: z.number().int().min(0).max(500).default(0),
  active: z.boolean().default(true),
  taxName: optionalText(30),
  /** Basis points: 1700 is 17%. */
  taxRateBps: z.number().int().min(0).max(5000).default(0),
  taxNumber: optionalText(40),
  pricesIncludeTax: z.boolean().default(true),
  compliance: complianceSchema.default('none'),
  /** Optional senders for this branch, under the business's own WhatsApp and SMS accounts. */
  whatsappPhoneNumberId: z
    .union([
      z
        .string()
        .trim()
        .regex(/^\d{13,20}$/, 'Phone Number ID is 13 to 20 digits'),
      z.literal(''),
    ])
    .transform((v) => v || null)
    .nullable()
    .default(null),
  smsFrom: z
    .union([
      z
        .string()
        .trim()
        .regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +923001234567'),
      z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9 ]{3,11}$/),
      z.literal(''),
    ])
    .transform((v) => v || null)
    .nullable()
    .default(null),
});
export type BranchInput = z.infer<typeof branchInputSchema>;

export const branchSchema = branchInputSchema.extend({
  id: idSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
  /** Active team members working here. */
  staffCount: z.number().int().min(0).default(0),
});
export type Branch = z.infer<typeof branchSchema>;

/** What the booking site shows about a branch: never the sender ids or tax number. */
export const publicBranchSchema = branchSchema.pick({
  id: true,
  name: true,
  address: true,
  city: true,
  region: true,
  postalCode: true,
  country: true,
  timezone: true,
  currency: true,
  phone: true,
  email: true,
  mapUrl: true,
  openingHours: true,
  taxName: true,
  taxRateBps: true,
  pricesIncludeTax: true,
  isDefault: true,
});
export type PublicBranch = z.infer<typeof publicBranchSchema>;

/** A service's price and availability at one branch. */
export const serviceBranchSchema = z.object({
  branchId: idSchema,
  offered: z.boolean(),
  /** In the branch's currency. Null means the service's normal price. */
  priceMinor: z.number().int().min(0).nullable(),
});
export type ServiceBranch = z.infer<typeof serviceBranchSchema>;

export const setServiceBranchesInputSchema = z.object({
  branches: z.array(serviceBranchSchema).max(200),
});

/** Who may see which branches. Null means every branch. */
export const branchAccessSchema = z.array(idSchema).min(1).max(200).nullable();

/** "Gulberg, Lahore" style label. */
export const branchPlace = (b: Pick<Branch, 'city' | 'region' | 'country'>): string =>
  [b.city, b.region].filter(Boolean).join(', ') || b.country;

/** One-line address for maps and messages. */
export const branchAddressLine = (
  b: Pick<Branch, 'address' | 'city' | 'region' | 'postalCode'>,
): string => [b.address, b.city, b.region, b.postalCode].filter(Boolean).join(', ');

/** A Google Maps link for the branch: its own link when set, else a search for the address. */
export const branchMapLink = (
  b: Pick<Branch, 'mapUrl' | 'address' | 'city' | 'region' | 'postalCode' | 'name'>,
): string | null => {
  if (b.mapUrl) return b.mapUrl;
  const line = branchAddressLine(b);
  return line
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.name}, ${line}`)}`
    : null;
};

/** The price of a service at a branch, for services whose base price is in `baseCurrency`. */
export const priceAtBranch = (
  basePriceMinor: number,
  baseCurrency: Currency,
  branch: { currency: Currency; override: ServiceBranch | undefined },
  /** The service's own base price, for packages scaled in the same ratio. */
  serviceBaseMinor = basePriceMinor,
): number | null => {
  const { override } = branch;
  if (override && !override.offered) return null;
  if (override?.priceMinor !== undefined && override.priceMinor !== null) {
    if (serviceBaseMinor <= 0) return override.priceMinor;
    return Math.round((basePriceMinor * override.priceMinor) / serviceBaseMinor);
  }
  // Another currency needs its own price; without one the branch cannot sell the service.
  return branch.currency === baseCurrency ? basePriceMinor : null;
};

export const defaultCurrencyFor = (country: Country): Currency => currencyByCountry[country];

/** Tax inside a price (inclusive) or on top of it (exclusive), in minor units. */
export const taxPart = (
  amountMinor: number,
  branch: { taxRateBps: number; pricesIncludeTax: boolean },
): number => {
  if (!branch.taxRateBps) return 0;
  return branch.pricesIncludeTax
    ? Math.round(amountMinor - amountMinor / (1 + branch.taxRateBps / 10_000))
    : Math.round((amountMinor * branch.taxRateBps) / 10_000);
};
