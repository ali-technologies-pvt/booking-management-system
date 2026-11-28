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
 */
export const detectTenant = (location: Location = window.location): string | null => {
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
