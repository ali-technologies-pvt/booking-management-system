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
    'platform.login': 'Signed in to Super Admin',
    'platform.tenant_suspended': 'Suspended',
    'platform.tenant_reactivated': 'Reactivated',
    'platform.tenant_created': 'Business created by the platform team',
    'platform.tenant_updated': 'Business details changed',
    'platform.tenant_deleted': 'Business deleted',
    'platform.subscription_changed': 'Plan changed',
    'platform.payment_recorded': 'Payment recorded',
    'platform.user_added': 'Team member added',
    'platform.user_removed': 'Team member removed',
    'platform.user_role_changed': 'Role changed',
    'platform.password_reset': 'Password reset',
    'platform.impersonated': 'Signed in as the business',
    'platform.plan_created': 'Plan created',
    'platform.plan_updated': 'Plan changed',
    'platform.plan_deleted': 'Plan deleted',
    'platform.settings_changed': 'Platform settings changed',
    'platform.admin_added': 'Platform admin added',
    'platform.admin_removed': 'Platform admin removed',
    'tenant.created': 'Business signed up',
    'user.login': 'Staff signed in',
  };
  return labels[action] ?? action.replace(/^[a-z]+\./, '').replaceAll('_', ' ');
};

/** "in 3 days", "2 days ago": for trial ends and paid-until dates. */
export const relativeDays = (iso: string, nowMs = Date.now()): string => {
  const days = Math.round((Date.parse(iso) - nowMs) / 86_400_000);
  if (days === 0) return 'today';
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  return rtf.format(days, 'day');
};
