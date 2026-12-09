import { config } from './config';

const STORAGE_KEY = 'booking:tenant';

const readStored = (): string | null => {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

const store = (slug: string) => {
  try {
    sessionStorage.setItem(STORAGE_KEY, slug);
  } catch {
    // Private mode: the ?tenant= parameter simply has to stay in the URL.
  }
};

/**
 * Works out which business this booking site is for:
 *   glow.example.com          -> "glow"   (production)
 *   localhost:5173/?tenant=glow -> "glow" (development and previews)
 *   booking.example.com/b/glow  -> "glow"   (one domain for every portal)
 */
/** '/b' when the portal is served under a path on a shared domain, '' when at the root. */
export const pathPrefix = import.meta.env.BASE_URL.replace(/\/+$/, '');

export const detectTenant = (location: Location = window.location): string | null => {
  // One domain for everything: booking.example.com/b/glow/... -> "glow".
  if (pathPrefix) {
    const rest = location.pathname.slice(pathPrefix.length).split('/').filter(Boolean);
    const slug = rest[0] ? decodeURIComponent(rest[0]).toLowerCase() : null;
    return slug && /^[a-z0-9-]{2,40}$/.test(slug) ? slug : null;
  }

  const fromQuery = new URLSearchParams(location.search).get('tenant');
  if (fromQuery) {
    store(fromQuery);
    return fromQuery;
  }

  const suffix = `.${config.rootDomain}`;
  if (location.hostname.endsWith(suffix)) {
    const sub = location.hostname.slice(0, -suffix.length);
    if (sub && !sub.includes('.') && sub !== 'www') return sub;
  }

  return readStored() ?? (config.defaultTenant || null);
};
