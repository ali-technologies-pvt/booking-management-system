import type { Currency } from '@platform/contracts';

/** Whole amounts for big headline numbers: "£4,510". */
export const wholeMoney = (minor: number, currency: Currency): string =>
  new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-GB', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
    minimumFractionDigits: 0,
  }).format(Math.round(minor / 100));

/** "£1.2k" style for chart axes, where full amounts would crowd the labels. */
export const compactMoney = (minor: number, currency: Currency): string => {
  const major = minor / 100;
  const symbol = currency === 'USD' ? '$' : currency === 'GBP' ? '£' : 'Rs ';
  if (major >= 1_000_000) return `${symbol}${(major / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  if (major >= 1000) return `${symbol}${(major / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${symbol}${Math.round(major)}`;
};
