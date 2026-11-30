import { Hono } from 'hono';
import {
  businessProfileSchema,
  clientPortalUrl,
  signupInputSchema,
  tenantSettingsSchema,
  updateBrandingInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { parse, readJson } from '../../lib/validate';
import { readProfile, updateBranding, updateProfile, updateSettings } from './tenants.repository';
import { publicProfile, signUpBusiness, toPublicTenant } from './tenants.service';

/** Sign-up (anyone), public tenant profile (booking site), and settings (owner only). */
export const tenantRoutes = new Hono<AppEnv>()
  .post('/signup', async (c) => {
    const input = parse(signupInputSchema, await readJson(c.req.raw));
    const session = await signUpBusiness(c.var.db, input, c.env.JWT_SECRET);
    return c.json({ data: session }, 201);
  })
  .get('/public/tenant', resolvePublicTenant, async (c) => {
    return c.json({ data: await toPublicTenant(c.var.db, c.var.tenant) });
  })
  /** Each business's booking page installs as its own app, named after the business. */
  .get('/public/manifest', resolvePublicTenant, async (c) => {
    const tenant = c.var.tenant;
    const home = clientPortalUrl(c.env.CLIENT_PORTAL_URL, tenant.slug, '/');
    const scope = home.includes('?') ? home.slice(0, home.indexOf('?')) : home;
    const assets = c.env.CLIENT_PORTAL_URL.replace(/\/+$/, '');
    const manifest = {
      id: scope,
      name: tenant.name,
      short_name: tenant.name.slice(0, 12),
      description: `Book at ${tenant.name}`,
      start_url: home,
      scope: scope.endsWith('/') ? scope : `${scope}/`,
      display: 'standalone',
      theme_color: tenant.branding.primaryColor,
      background_color: '#ffffff',
      icons: [
        { src: `${assets}/icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${assets}/icon-512.png`, sizes: '512x512', type: 'image/png' },
        { src: `${assets}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    };
    return c.body(JSON.stringify(manifest), 200, {
      'Content-Type': 'application/manifest+json',
      'Cache-Control': 'public, max-age=3600',
    });
  })
  .get('/public/profile', resolvePublicTenant, async (c) => {
    return c.json({ data: await publicProfile(c.var.db, c.var.tenant.id, c.var.tenant.settings) });
  })
  .get('/settings', requireAuth, async (c) => {
    const [profile, business] = await Promise.all([
      toPublicTenant(c.var.db, c.var.tenant),
      readProfile(c.var.db, c.var.tenant.id),
    ]);
    return c.json({
      data: { profile, branding: profile.branding, booking: c.var.tenant.settings, business },
    });
  })
  .put('/settings/profile', requireAuth, requirePermission('manageSettings'), async (c) => {
    const profile = parse(businessProfileSchema, await readJson(c.req.raw));
    await updateProfile(c.var.db, c.var.auth.tenantId, profile);
    return c.json({ data: profile });
  })
  .patch('/settings/branding', requireAuth, requirePermission('manageSettings'), async (c) => {
    const changes = parse(updateBrandingInputSchema, await readJson(c.req.raw));
    const tenant = c.var.tenant;
    const branding = { ...tenant.branding, ...changes };
    await updateBranding(c.var.db, tenant.id, branding);
    return c.json({ data: branding });
  })
  .put('/settings/booking', requireAuth, requirePermission('manageSettings'), async (c) => {
    const changes = parse(tenantSettingsSchema.partial(), await readJson(c.req.raw));
    const settings = parse(tenantSettingsSchema, { ...c.var.tenant.settings, ...changes });
    await updateSettings(c.var.db, c.var.auth.tenantId, settings);
    return c.json({ data: settings });
  });
