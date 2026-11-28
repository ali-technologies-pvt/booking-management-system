import type { Country } from '@platform/contracts';

export const dialCode: Record<Country, string> = { US: '+1', GB: '+44', PK: '+92' };

/** Turns "0300 1234567" or "+92 300 1234567" into "+923001234567". */
export const toE164 = (typed: string, country: Country): string => {
  const trimmed = typed.trim();
  if (trimmed.startsWith('+')) return `+${trimmed.replace(/\D/g, '')}`;
  const digits = trimmed.replace(/\D/g, '').replace(/^0+/, '');
  return `${dialCode[country]}${digits}`;
};
