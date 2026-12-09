import { z } from 'zod';

/** Countries we operate in. Drives currency, gateways, formats and legal defaults. */
export const countrySchema = z.enum(['US', 'GB', 'PK']);
export type Country = z.infer<typeof countrySchema>;

export const currencySchema = z.enum(['USD', 'GBP', 'PKR']);
export type Currency = z.infer<typeof currencySchema>;

/** Default currency for each country. A tenant can only charge in its own currency in the MVP. */
export const currencyByCountry: Record<Country, Currency> = {
  US: 'USD',
  GB: 'GBP',
  PK: 'PKR',
};

/** ULID: 26 chars, Crockford base32. Every id in the system uses this format. */
export const idSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'Invalid id');

/** Calendar date in the branch's own timezone, e.g. 2026-11-28. */
export const localDateSchema = z.iso.date();

/** Instant in time, always sent as UTC ISO-8601, e.g. 2026-11-28T15:00:00.000Z. */
export const instantSchema = z.iso.datetime();

/** Phone numbers are always stored in E.164 so WhatsApp and SMS providers accept them. */
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Use international format, e.g. +923001234567');

export const emailSchema = z.email().trim().toLowerCase();

/** IANA timezone such as Europe/London. Validated against the runtime's timezone database. */
export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Unknown timezone');

/** Money is always integer minor units (cents, pence, paisa) to avoid floating point errors. */
export const moneySchema = z.object({
  amount: z.number().int().nonnegative(),
  currency: currencySchema,
});
export type Money = z.infer<typeof moneySchema>;

/** Subdomains the platform itself uses, so no business can take them as its link. */
export const reservedSlugs: ReadonlySet<string> = new Set([
  'admin',
  'api',
  'app',
  'www',
  'mail',
  'help',
  'support',
  'status',
  'static',
  'assets',
  'cdn',
  'docs',
  'portal',
  'platform',
]);

/** Lowercase URL-safe identifier used in subdomains, e.g. glow-clinic. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, 'Use 3-40 letters, numbers or dashes')
  .refine((slug) => !reservedSlugs.has(slug), 'That link is taken, try another');

export const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1f5a48');
