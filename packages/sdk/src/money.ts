import type { Currency } from '@platform/contracts';

const localeFor: Record<Currency, string> = { USD: 'en-US', GBP: 'en-GB', PKR: 'en-PK' };

/** Formats integer minor units: 1500000 PKR -> "Rs 15,000", 4500 GBP -> "£45.00". */
export const formatMoney = (amountMinor: number, currency: Currency): string => {
  const whole = currency === 'PKR' && amountMinor % 100 === 0;
  return new Intl.NumberFormat(localeFor[currency], {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountMinor / 100);
};

/** Converts what a person types ("45.50") into minor units (4550). Returns null if it is not a price. */
export const parseMoney = (text: string): number | null => {
  const cleaned = text.replace(/[^0-9.]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
};
