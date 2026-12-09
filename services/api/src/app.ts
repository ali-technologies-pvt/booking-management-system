import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './env';
import { requestContext } from './middleware/context';
import { handleError, handleNotFound } from './middleware/errors';
import { appointmentRoutes } from './modules/appointments/appointments.routes';
import { authRoutes } from './modules/auth/auth.routes';
import { bookingRoutes } from './modules/bookings/bookings.routes';
import { paymentWebhookRoutes } from './modules/payments/payments.routes';
import { reportRoutes } from './modules/reports/reports.routes';
import { pushRoutes } from './modules/push/push.routes';
import { promotionRoutes } from './modules/promotions/promotions.routes';
import { campaignRoutes, unsubscribeRoutes } from './modules/campaigns/campaigns.routes';
import { resendWebhookRoutes } from './modules/email/resend-webhook.routes';
import { clientBookingRoutes } from './modules/client-bookings/client-bookings.routes';
import { customerRoutes } from './modules/customers/customers.routes';
import { mediaRoutes } from './modules/media/media.routes';
import { catalogRoutes } from './modules/catalog/catalog.routes';
import { clientRoutes } from './modules/clients/clients.routes';
import { integrationRoutes } from './modules/integrations/integrations.routes';
import { notificationSetupRoutes } from './modules/notification-setup/notification-setup.routes';
import { platformRoutes } from './modules/platform/platform.routes';
import { accountRoutes } from './modules/console/account.routes';
import { consoleRoutes } from './modules/console/console.routes';
import { realtimeRoutes } from './modules/realtime/realtime.routes';
import { staffRoutes } from './modules/staff/staff.routes';
import { tenantRoutes } from './modules/tenants/tenants.routes';
import { teamRoutes } from './modules/team/team.routes';
import { profileRoutes } from './modules/profiles/profiles.routes';
import { recordRoutes } from './modules/records/records.routes';
import { branchRoutes } from './modules/branches/branches.routes';
import { formRoutes, publicFormRoutes } from './modules/forms/forms.routes';

/**
 * Builds the API. Every route lives under /v1 so a future /v2 can run side by side.
 *
 *   /v1/signup, /v1/settings/*            tenants
 *   /v1/auth/*                            staff sign-in
 *   /v1/services, /v1/staff               catalog (Business Portal)
 *   /v1/appointments, /v1/clients         front desk (Business Portal)
 *   /v1/public/*                          Client Portal (no sign-in)
 *   /v1/platform/*                        Super Admin Portal
 */
export const createApp = () => {
  const v1 = new Hono<AppEnv>()
    .route('/', tenantRoutes)
    .route('/auth', authRoutes)
    .route('/', catalogRoutes)
    .route('/', branchRoutes)
    .route('/', mediaRoutes)
    .route('/', customerRoutes)
    .route('/', staffRoutes)
    .route('/', teamRoutes)
    .route('/', profileRoutes)
    .route('/', recordRoutes)
    .route('/', formRoutes)
    .route('/', bookingRoutes)
    .route('/', clientBookingRoutes)
    .route('/', publicFormRoutes)
    .route('/', paymentWebhookRoutes)
    .route('/', promotionRoutes)
    .route('/', campaignRoutes)
    .route('/', unsubscribeRoutes)
    .route('/', resendWebhookRoutes)
    .route('/', pushRoutes)
    .route('/', reportRoutes)
    .route('/appointments', appointmentRoutes)
    .route('/clients', clientRoutes)
    .route('/settings/integrations', integrationRoutes)
    .route('/settings/notification-setup', notificationSetupRoutes)
    .route('/', realtimeRoutes)
    .route('/', accountRoutes)
    .route('/platform', platformRoutes)
    // After platformRoutes, so its requirePlatformAdmin guard runs first.
    .route('/platform', consoleRoutes);

  const app = new Hono<AppEnv>();
  app.use('*', requestContext);
  app.use(
    '*',
    secureHeaders({
      // Photos under /v1/media are shown by the portals, which may live on other origins.
      crossOriginResourcePolicy: 'cross-origin',
    }),
  );
  // Bookings change by the second, so no browser, phone or proxy may keep an old answer.
  // Routes that are safe to cache (photos, the app manifest) set their own header.
  app.use('*', async (c, next) => {
    await next();
    if (c.res.status === 101 || c.res.headers.has('Cache-Control')) return;
    try {
      c.res.headers.set('Cache-Control', 'no-store');
    } catch {
      // Responses passed through from another fetch can have locked headers; leave them.
    }
  });
  app.use(
    '*',
    cors({
      origin: (origin, c) =>
        allowedOrigins(c.env.ALLOWED_ORIGINS, c.env.ROOT_DOMAIN).some((rule) => rule(origin))
          ? origin
          : null,
      allowHeaders: ['Content-Type', 'Authorization', 'X-Tenant', 'X-Branch', 'X-Request-Id'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      exposeHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );
  app.get('/health', (c) => c.json({ data: { ok: true } }));
  app.route('/v1', v1);
  app.onError(handleError);
  app.notFound(handleNotFound);
  return app;
};

/** Exact origins from config, plus any https subdomain of the root domain (tenant booking sites). */
const allowedOrigins = (list: string, rootDomain: string): ((origin: string) => boolean)[] => {
  const exact = list
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return [
    (origin) => exact.includes(origin),
    (origin) => {
      try {
        const url = new URL(origin);
        return url.protocol === 'https:' && url.hostname.endsWith(`.${rootDomain}`);
      } catch {
        return false;
      }
    },
  ];
};

export type ApiApp = ReturnType<typeof createApp>;
