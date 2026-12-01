import type { CalendarDO, TenantEventsDO } from '@platform/realtime';
import type {
  Branding,
  Country,
  Currency,
  NotificationJob,
  Role,
  TenantSettings,
} from '@platform/contracts';
import type { Database } from '@platform/db';

/** Cloudflare bindings available to the API worker (see wrangler.jsonc). */
export interface Env {
  DB: D1Database;
  CALENDAR: DurableObjectNamespace<CalendarDO>;
  EVENTS: DurableObjectNamespace<TenantEventsDO>;
  NOTIFICATIONS: Queue<NotificationJob>;
  /** Service and business photos. */
  MEDIA: KVNamespace;
  /** Secret used to sign access tokens. Set with `wrangler secret put JWT_SECRET`. */
  JWT_SECRET: string;
  /** 32 random bytes (base64) used to encrypt tenant credentials. `openssl rand -base64 32`. */
  ENCRYPTION_KEY: string;
  /** Comma-separated list of browser origins allowed to call the API. */
  ALLOWED_ORIGINS: string;
  /** Root domain for tenant subdomains, e.g. example.com -> glow.example.com. */
  ROOT_DOMAIN: string;
  /** Where Client Portals live, e.g. https://yourdomain.com. Used for payment return links. */
  CLIENT_PORTAL_URL: string;
  /**
   * This API's public address when it sits behind the one-domain gateway, e.g.
   * https://booking.example.com/api. Empty means the address the request came in on.
   */
  API_PUBLIC_URL?: string;
  /** Resend key for client emails. Optional: without it, the email test in Super Admin is off. */
  RESEND_API_KEY?: string;
  /** Brevo key; used instead of Resend when set. */
  BREVO_API_KEY?: string;
  /** Sender verified in Resend, e.g. "Bookings <bookings@quickslogix.com>". */
  EMAIL_FROM?: string;
  /** "whsec_..." from the Resend webhook the deploy script creates. Empty turns bounce tracking off. */
  RESEND_WEBHOOK_SECRET?: string;
  /** Public VAPID key for browser notifications. Empty turns notifications off. */
  VAPID_PUBLIC_KEY: string;
  APP_ENV: 'development' | 'test' | 'staging' | 'production';
}

export interface AuthContext {
  userId: string;
  tenantId: string;
  role: Role;
  /** Set when a platform admin is signed in as this business for support. */
  impersonatorId?: string;
  /** Branches this person may see; null means every branch. Loaded per request, not from the token. */
  branchIds?: string[] | null;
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
    /**
     * The branch picked in the Business Portal's branch switcher (X-Branch header), or null for
     * every branch the person may see. Use `branchScope(c)` to filter lists.
     */
    branchId: string | null;
    /** Set by requirePlatformAdmin on Super Admin Portal routes. */
    platformAdminId: string;
    /** Set by requireCustomer on booking-site account routes. */
    customerAccountId: string;
  };
}
