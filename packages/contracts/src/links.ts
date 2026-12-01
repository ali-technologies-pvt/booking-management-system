/**
 * Addresses of a business's Client Portal, in one of three shapes depending on `base`:
 *   https://booking.example.com/b  -> https://booking.example.com/b/glow/...   (one domain)
 *   https://example.com            -> https://glow.example.com/...             (subdomains)
 *   http://localhost:5173          -> http://localhost:5173/...?tenant=glow    (dev, workers.dev)
 * Plain string work instead of URL, so this runs in every runtime without DOM types.
 */
/**
 * Hosts that cannot give each business its own subdomain: local dev, and Cloudflare's free
 * workers.dev / pages.dev addresses used before a custom domain is added. There the business
 * goes in ?tenant= instead (the Client Portal reads both).
 */
export const tenantInQuery = (hostname: string): boolean =>
  hostname === 'localhost' ||
  hostname === '127.0.0.1' ||
  hostname.endsWith('.workers.dev') ||
  hostname.endsWith('.pages.dev');

export const clientPortalUrl = (base: string, slug: string, path = '/'): string => {
  const match = /^(https?:\/\/)([^/:?#]+)(:\d+)?(\/[^?#]*)?/.exec(base.trim());
  if (!match) throw new Error(`Not a web address: ${base}`);
  const [, scheme, host, port = '', basePath = ''] = match;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  // One domain for everything (https://booking.example.com/b): each business is a path.
  const prefix = basePath.replace(/\/+$/, '');
  if (prefix) {
    return `${scheme}${host}${port}${prefix}/${encodeURIComponent(slug)}${cleanPath === '/' ? '' : cleanPath}`;
  }
  if (tenantInQuery(host ?? '')) {
    return `${scheme}${host}${port}${cleanPath}?tenant=${encodeURIComponent(slug)}`;
  }
  return `${scheme}${slug}.${host}${port}${cleanPath}`;
};

/** The private "manage my booking" page for one appointment. */
export const manageBookingUrl = (
  base: string,
  slug: string,
  appointmentId: string,
  linkKey: string,
): string => clientPortalUrl(base, slug, `/bookings/${appointmentId}/${linkKey}`);
