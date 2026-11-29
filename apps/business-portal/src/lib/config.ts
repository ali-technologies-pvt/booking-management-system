import { tenantInQuery } from '@platform/contracts';

/** Build-time settings from .env files (see .env.example). */
export const config = {
  apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8787',
  bookingUrl: import.meta.env.VITE_BOOKING_URL ?? 'http://localhost:5173',
};

/** The public booking link for a business, ready to share on Instagram or WhatsApp. */
export const bookingLink = (slug: string): string => {
  const url = new URL(config.bookingUrl);
  if (tenantInQuery(url.hostname)) {
    url.searchParams.set('tenant', slug);
    return url.toString();
  }
  url.hostname = `${slug}.${url.hostname}`;
  return url.toString();
};
