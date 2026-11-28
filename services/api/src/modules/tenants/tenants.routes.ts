import { Hono } from 'hono';
import {
  signupInputSchema,
  tenantSettingsSchema,
  updateBrandingInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { parse, readJson } from '../../lib/validate';
import { updateBranding, updateSettings } from './tenants.repository';
import { signUpBusiness, toPublicTenant } from './tenants.service';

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
  .get('/settings', requireAuth, async (c) => {
    const profile = await toPublicTenant(c.var.db, c.var.tenant);
    return c.json({
      data: { profile, branding: profile.branding, booking: c.var.tenant.settings },
    });
  })
  .patch('/settings/branding', requireAuth, requirePermission('manageSettings'), async (c) => {
    const changes = parse(updateBrandingInputSchema, await readJson(c.req.raw));
    const tenant = c.var.tenant;
    const branding = { ...tenant.branding, ...changes };
    await updateBranding(c.var.db, tenant.id, branding);
    return c.json({ data: branding });
  })
  .put('/settings/booking', requireAuth, requirePermission('manageSettings'), async (c) => {
    const settings = parse(tenantSettingsSchema, await readJson(c.req.raw));
    await updateSettings(c.var.db, c.var.auth.tenantId, settings);
    return c.json({ data: settings });
  });
