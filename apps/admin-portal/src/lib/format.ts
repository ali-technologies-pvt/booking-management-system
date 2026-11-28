import type { Country } from '@platform/contracts';

export const countryNames: Record<Country, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  PK: 'Pakistan',
};

/** Dates in the admin's own locale and time zone, e.g. "28 Nov 2026". */
export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(
    new Date(iso),
  );

export const formatDateTime = (iso: string): string =>
  new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));

export const formatCount = (value: number): string => new Intl.NumberFormat().format(value);

/** Plain words for audit actions shown in a business's history. */
export const actionLabel = (action: string): string => {
  const labels: Record<string, string> = {
    'platform.tenant_suspended': 'Suspended',
    'platform.tenant_reactivated': 'Reactivated',
    'tenant.created': 'Business created',
  };
  return labels[action] ?? action.replace(/^[a-z]+\./, '').replaceAll('_', ' ');
};
