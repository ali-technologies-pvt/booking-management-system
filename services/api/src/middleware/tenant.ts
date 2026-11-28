import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';
import { AppError } from '../lib/errors';
import { findTenantBySlug } from '../modules/tenants/tenants.repository';

/**
 * Works out which business a public request is for, in this order:
 *  1. the `X-Tenant` header (sent by the booking site),
 *  2. the `tenant` query parameter (WebSockets cannot send headers),
 *  3. the subdomain, e.g. glow.example.com -> "glow".
 * Custom domains (book.glowclinic.com) are added in Phase 2 via a hostname lookup.
 */
export const resolvePublicTenant = createMiddleware<AppEnv>(async (c, next) => {
  const slug =
    c.req.header('X-Tenant') ??
    c.req.query('tenant') ??
    slugFromHost(new URL(c.req.url).hostname, c.env.ROOT_DOMAIN);
  if (!slug) throw new AppError('TENANT_NOT_FOUND', 'Business not found');

  const tenant = await findTenantBySlug(c.var.db, slug.toLowerCase());
  if (!tenant || tenant.status !== 'active') {
    throw new AppError('TENANT_NOT_FOUND', 'Business not found');
  }

  c.set('tenant', tenant);
  await next();
});

export const slugFromHost = (hostname: string, rootDomain: string): string | null => {
  const suffix = `.${rootDomain}`;
  if (!hostname.endsWith(suffix)) return null;
  const sub = hostname.slice(0, -suffix.length);
  return sub && !sub.includes('.') && sub !== 'www' && sub !== 'api' ? sub : null;
};
