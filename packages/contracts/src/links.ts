/**
 * Addresses of a business's Client Portal. In production each business has its own subdomain
 * (glow.yourdomain.com); locally there is no wildcard DNS, so the business goes in ?tenant=.
 *
 * `base` is where Client Portals live, e.g. https://yourdomain.com or http://localhost:5173.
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
  const match = /^(https?:\/\/)([^/:?#]+)(:\d+)?/.exec(base.trim());
  if (!match) throw new Error(`Not a web address: ${base}`);
  const [, scheme, host, port = ''] = match;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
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
