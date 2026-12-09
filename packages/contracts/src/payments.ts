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

/** Stripe accounts in the USA and UK take USD and GBP. Pakistan uses PayFast instead. */
export const stripeCurrencies: readonly Currency[] = ['USD', 'GBP'];

/**
 * PayFast (Pakistan) hosted checkout. The business gets these from its PayFast merchant portal.
 * Clients pay on PayFast's own page by card, bank account or wallet (JazzCash, Easypaisa).
 */
export const payfastConfigSchema = z.object({
  merchantId: z
    .string()
    .trim()
    .regex(/^\d{1,20}$/, 'Merchant ID is the number PayFast gave you'),
  /** Shown on PayFast's payment page; must match the name registered with PayFast. */
  merchantName: z.string().trim().min(2).max(100),
  securedKey: z.string().trim().min(8, 'Paste the secured key from PayFast').max(200),
  /** PayFast's test (UAT) environment, for test merchant credentials. */
  testMode: z.boolean().default(false),
});
export type PayfastConfig = z.infer<typeof payfastConfigSchema>;

export const payfastCurrencies: readonly Currency[] = ['PKR'];

/** Which gateway a business in this currency connects. */
export const paymentProviderFor = (currency: Currency): 'stripe' | 'payfast' =>
  payfastCurrencies.includes(currency) ? 'payfast' : 'stripe';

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

/**
 * Where to send the client to pay. Stripe is a plain link. PayFast needs a form POSTed to its
 * page, so `fields` holds the form values; when present, the browser submits them to `url`.
 */
export const checkoutSchema = z.object({
  url: z.string().url(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type Checkout = z.infer<typeof checkoutSchema>;

/**
 * What is due online for one booking. A branch in another currency charges its own price, so
 * a fixed deposit (set in the business currency) moves in the same ratio as the price.
 */
export const amountDueForBooking = (
  service: {
    priceMinor: number;
    currency: Currency;
    depositType: DepositType;
    depositValue: number;
  },
  booking: { priceMinor: number; currency: Currency },
): number => {
  if (service.depositType === 'fixed' && booking.currency !== service.currency) {
    const scaled =
      service.priceMinor > 0
        ? Math.round((service.depositValue * booking.priceMinor) / service.priceMinor)
        : service.depositValue;
    return amountDueNow({ ...service, depositValue: scaled, priceMinor: booking.priceMinor });
  }
  return amountDueNow({ ...service, priceMinor: booking.priceMinor });
};
