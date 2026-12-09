import type { Currency } from '@platform/contracts';

const locale = (currency: Currency) => (currency === 'USD' ? 'en-US' : 'en-GB');

/** "£79", "Rs 12,999": whole amounts, since plan prices never use pennies. */
export const money = (minor: number, currency: Currency): string =>
  new Intl.NumberFormat(locale(currency), {
    style: 'currency',
    currency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);

/** "£1.2k" for chart labels. */
export const compactMoney = (minor: number, currency: Currency): string => {
  const major = minor / 100;
  const symbol = currency === 'USD' ? '$' : currency === 'GBP' ? '£' : 'Rs ';
  if (major >= 1_000_000) return `${symbol}${(major / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (major >= 1000) return `${symbol}${(major / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${symbol}${Math.round(major)}`;
};

export const currencies: Currency[] = ['USD', 'GBP', 'PKR'];

/** Typed price field: "79" or "79.50" into minor units. */
export const toMinor = (text: string): number =>
  Math.round(Number(text.replace(/[^\d.]/g, '') || 0) * 100);
export const fromMinor = (minor: number): string =>
  minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
