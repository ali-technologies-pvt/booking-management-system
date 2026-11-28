import { z } from 'zod';
import type { Currency } from './common';
import type { DepositType } from './catalog';

/**
 * Online payments. Each business connects its OWN payment account, so money goes straight to the
 * business. Card details are typed on the gateway's hosted page and never reach this platform.
 */

/** Stripe Checkout. Secret key starts sk_ (or rk_ for a restricted key); webhook secret starts whsec_. */
export const stripeConfigSchema = z.object({
  secretKey: z
    .string()
    .trim()
    .regex(
      /^(sk|rk)_(test|live)_[A-Za-z0-9]{10,200}$/,
      'Paste the secret key that starts with sk_',
    ),
  webhookSecret: z
    .string()
    .trim()
    .regex(/^whsec_[A-Za-z0-9]{10,200}$/, 'Paste the signing secret that starts with whsec_'),
});
export type StripeConfig = z.infer<typeof stripeConfigSchema>;

/** Stripe accounts in the USA and UK take USD and GBP. Pakistan uses a local gateway instead. */
export const stripeCurrencies: readonly Currency[] = ['USD', 'GBP'];

export const paymentStatusSchema = z.enum(['pending', 'paid', 'expired', 'failed']);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

/**
 * What a client pays online when they choose to pay by card: the deposit if the service has one,
 * otherwise the full price. Percent deposits round to the nearest minor unit.
 */
export const amountDueNow = (service: {
  priceMinor: number;
  depositType: DepositType;
  depositValue: number;
}): number => {
  switch (service.depositType) {
    case 'fixed':
      return Math.min(service.depositValue, service.priceMinor);
    case 'percent':
      return Math.min(
        service.priceMinor,
        Math.round((service.priceMinor * service.depositValue) / 100),
      );
    case 'none':
      return service.priceMinor;
  }
};

/** How long an unpaid card booking holds its time before it is given back. */
export const PAYMENT_WINDOW_MINUTES = 30;

export const payInputSchema = z.object({ key: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const checkoutSchema = z.object({ url: z.string().url() });
export type Checkout = z.infer<typeof checkoutSchema>;
