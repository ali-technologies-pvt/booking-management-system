import type { CalendarDO, TenantEventsDO } from '@platform/realtime';
import type { Branding, Country, Currency, Role, TenantSettings } from '@platform/contracts';
import type { Database } from '@platform/db';

/** Cloudflare bindings available to the API worker (see wrangler.jsonc). */
export interface Env {
  DB: D1Database;
  CALENDAR: DurableObjectNamespace<CalendarDO>;
  EVENTS: DurableObjectNamespace<TenantEventsDO>;
  NOTIFICATIONS: Queue<NotificationJob>;
  /** Secret used to sign access tokens. Set with `wrangler secret put JWT_SECRET`. */
  JWT_SECRET: string;
  /** Comma-separated list of browser origins allowed to call the API. */
  ALLOWED_ORIGINS: string;
  /** Root domain for tenant subdomains, e.g. example.com -> glow.example.com. */
  ROOT_DOMAIN: string;
  APP_ENV: 'development' | 'test' | 'staging' | 'production';
}

/** Messages the API puts on the notifications queue. */
export interface NotificationJob {
  type: 'appointment.confirmed' | 'appointment.cancelled';
  tenantId: string;
  appointmentId: string;
}

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: Role;
}

/** The business a request is for, loaded once per request by the tenant or auth middleware. */
export interface TenantContext {
  id: string;
  slug: string;
  name: string;
  country: Country;
  currency: Currency;
  status: 'active' | 'suspended';
  branding: Branding;
  settings: TenantSettings;
}

/** Hono generics: what every handler can read from `c.env` and `c.var`. */
export interface AppEnv {
  Bindings: Env;
  Variables: {
    requestId: string;
    db: Database;
    auth: AuthContext;
    tenant: TenantContext;
  };
}
