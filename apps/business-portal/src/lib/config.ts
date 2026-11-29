import { clientPortalUrl } from '@platform/contracts';

/** Build-time settings from .env files (see .env.example). */
export const config = {
  apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8787',
  bookingUrl: import.meta.env.VITE_BOOKING_URL ?? 'http://localhost:5173',
};

/** The public booking link for a business, ready to share on Instagram or WhatsApp. */
export const bookingLink = (slug: string): string => clientPortalUrl(config.bookingUrl, slug);

/** Full address of a stored photo; the API gives paths like /v1/media/<key>. */
export const mediaUrl = (path: string): string => `${config.apiUrl.replace(/\/+$/, '')}${path}`;
