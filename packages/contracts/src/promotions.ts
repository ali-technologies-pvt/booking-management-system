import { z } from 'zod';
import { idSchema, instantSchema } from './common';

/**
 * Promo codes a business gives its clients (for example WELCOME10). A code takes a percentage
 * or a fixed amount off the service price when a client books online. The deposit, if any, is
 * worked out from the discounted price.
 */

export const promoCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,20}$/, 'Use 3-20 letters, numbers, dashes or underscores');

export const discountTypeSchema = z.enum(['percent', 'fixed']);
export type DiscountType = z.infer<typeof discountTypeSchema>;

const promotionFields = {
  code: promoCodeSchema,
  discountType: discountTypeSchema,
  /** Percent (1-100) or an amount in minor units (pence, cents, paisa). */
  value: z.number().int().positive(),
  startsAt: instantSchema.nullable().default(null),
  endsAt: instantSchema.nullable().default(null),
  /** How many bookings may use it in total. Empty means no limit. */
  maxUses: z.number().int().positive().nullable().default(null),
};

export const promotionInputSchema = z
  .object({ ...promotionFields, active: z.boolean().default(true) })
  .refine((p) => p.discountType !== 'percent' || p.value <= 100, {
    message: 'A percent discount cannot be more than 100',
    path: ['value'],
  })
  .refine((p) => !p.startsAt || !p.endsAt || Date.parse(p.endsAt) > Date.parse(p.startsAt), {
    message: 'The end must be after the start',
    path: ['endsAt'],
  });
export type PromotionInput = z.infer<typeof promotionInputSchema>;

export const promotionSchema = z.object({
  id: idSchema,
  ...promotionFields,
  active: z.boolean(),
  usedCount: z.number().int(),
  createdAt: instantSchema,
});
export type Promotion = z.infer<typeof promotionSchema>;

/** A client types a code on the booking page and sees the new price before confirming. */
export const checkPromoQuerySchema = z.object({
  serviceId: idSchema,
  packageId: idSchema.optional(),
  code: promoCodeSchema,
});
export type CheckPromoQuery = z.infer<typeof checkPromoQuerySchema>;

export const promoCheckSchema = z.object({
  valid: z.boolean(),
  discountMinor: z.number().int(),
  finalPriceMinor: z.number().int(),
});
export type PromoCheck = z.infer<typeof promoCheckSchema>;

/** How much a code takes off. Never more than the price, so the total cannot go below zero. */
export const discountFor = (
  priceMinor: number,
  promo: { discountType: DiscountType; value: number },
): number =>
  Math.min(
    priceMinor,
    promo.discountType === 'percent' ? Math.round((priceMinor * promo.value) / 100) : promo.value,
  );

/** Why a code cannot be used right now, or null when it can. Only used on the server. */
export const promotionProblem = (
  promo: {
    active: boolean;
    startsAt: string | null;
    endsAt: string | null;
    maxUses: number | null;
    usedCount: number;
  },
  nowMs: number,
): string | null => {
  if (!promo.active) return 'inactive';
  if (promo.startsAt && Date.parse(promo.startsAt) > nowMs) return 'not started';
  if (promo.endsAt && Date.parse(promo.endsAt) <= nowMs) return 'expired';
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) return 'used up';
  return null;
};
