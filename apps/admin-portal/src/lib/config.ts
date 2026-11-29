import { clientPortalUrl } from '@platform/contracts';

/** Build-time settings from .env files (see .env.example). */
export const config = {
  apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:8787',
  clientPortalUrl: import.meta.env.VITE_CLIENT_PORTAL_URL ?? 'http://localhost:5173',
};

/** A business's Client Portal address, e.g. https://glow.example.com. */
export const clientPortalLink = (slug: string): string =>
  clientPortalUrl(config.clientPortalUrl, slug);
