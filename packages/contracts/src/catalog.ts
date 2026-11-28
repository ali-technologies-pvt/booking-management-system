import { z } from 'zod';
import { currencySchema, idSchema } from './common';

export const depositTypeSchema = z.enum(['none', 'fixed', 'percent']);
export type DepositType = z.infer<typeof depositTypeSchema>;

const serviceFields = {
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).nullable(),
  category: z.string().trim().max(60).nullable(),
  durationMin: z
    .number()
    .int()
    .min(5)
    .max(8 * 60),
  bufferBeforeMin: z.number().int().min(0).max(120),
  bufferAfterMin: z.number().int().min(0).max(120),
  priceMinor: z.number().int().nonnegative(),
  depositType: depositTypeSchema,
  /** Minor units when fixed, whole percent (0-100) when percent. */
  depositValue: z.number().int().nonnegative(),
  active: z.boolean(),
};

export const serviceInputSchema = z
  .object({
    ...serviceFields,
    description: serviceFields.description.default(null),
    category: serviceFields.category.default(null),
    bufferBeforeMin: serviceFields.bufferBeforeMin.default(0),
    bufferAfterMin: serviceFields.bufferAfterMin.default(0),
    depositType: serviceFields.depositType.default('none'),
    depositValue: serviceFields.depositValue.default(0),
    active: serviceFields.active.default(true),
    staffIds: z.array(idSchema).default([]),
  })
  .refine((s) => s.depositType !== 'percent' || s.depositValue <= 100, {
    message: 'A percent deposit cannot be more than 100',
    path: ['depositValue'],
  })
  .refine((s) => s.depositType !== 'fixed' || s.depositValue <= s.priceMinor, {
    message: 'A deposit cannot be more than the price',
    path: ['depositValue'],
  });
export type ServiceInput = z.infer<typeof serviceInputSchema>;

export const serviceSchema = z.object({
  id: idSchema,
  ...serviceFields,
  currency: currencySchema,
  staffIds: z.array(idSchema),
});
export type Service = z.infer<typeof serviceSchema>;
