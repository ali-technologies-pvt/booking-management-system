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

/** One option inside a service, e.g. "2 areas". Its own price and length. */
export const packageInputSchema = z.object({
  /** Present when editing an existing package, so bookings keep pointing at it. */
  id: idSchema.optional(),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(240).nullable().default(null),
  priceMinor: z.number().int().nonnegative(),
  durationMin: z
    .number()
    .int()
    .min(5)
    .max(8 * 60),
  active: z.boolean().default(true),
});
export type PackageInput = z.infer<typeof packageInputSchema>;

export const servicePackageSchema = packageInputSchema.extend({
  id: idSchema,
  description: z.string().nullable(),
  active: z.boolean(),
});
export type ServicePackage = z.infer<typeof servicePackageSchema>;

/** A stored photo. `path` is relative to the API address, e.g. /v1/media/t/…/x.jpg. */
export const mediaSchema = z.object({
  id: idSchema,
  path: z.string(),
  alt: z.string().nullable(),
});
export type Media = z.infer<typeof mediaSchema>;

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;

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
    packages: z.array(packageInputSchema).max(20).default([]),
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
  packages: z.array(servicePackageSchema),
  images: z.array(mediaSchema),
});

/** The lowest active price, for "from £99" labels. */
export const fromPrice = (service: Pick<Service, 'priceMinor' | 'packages'>): number => {
  const prices = service.packages.filter((p) => p.active).map((p) => p.priceMinor);
  return prices.length ? Math.min(...prices) : service.priceMinor;
};

/**
 * The service as it is booked: with a package, its price and length replace the service's.
 * A fixed deposit never exceeds the package price.
 */
export const asBooked = <S extends Service>(service: S, packageId: string | null | undefined) => {
  if (!packageId) {
    if (service.packages.some((p) => p.active)) return null;
    return { service, package: null };
  }
  const chosen = service.packages.find((p) => p.id === packageId && p.active);
  if (!chosen) return null;
  return {
    service: {
      ...service,
      priceMinor: chosen.priceMinor,
      durationMin: chosen.durationMin,
      depositValue:
        service.depositType === 'fixed'
          ? Math.min(service.depositValue, chosen.priceMinor)
          : service.depositValue,
    },
    package: chosen,
  };
};
export type Service = z.infer<typeof serviceSchema>;
