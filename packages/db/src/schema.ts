/**
 * Database schema for Cloudflare D1 (SQLite).
 *
 * Conventions:
 * - Every id is a ULID string.
 * - Every row a tenant owns has `tenant_id`, and every query filters by it.
 * - Instants are stored as epoch milliseconds (UTC). Timezones live on the branch.
 * - Money is stored as integer minor units next to a currency code.
 * - Sensitive free text (medical notes) is encrypted before it reaches this layer.
 */
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const id = () => text('id').primaryKey();
const tenantId = () =>
  text('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' });
const createdAt = () =>
  integer('created_at')
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer('updated_at')
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

export const tenants = sqliteTable('tenants', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  country: text('country', { enum: ['US', 'GB', 'PK'] }).notNull(),
  currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }).notNull(),
  status: text('status', { enum: ['active', 'suspended'] })
    .notNull()
    .default('active'),
  /** JSON: primaryColor, accentColor, logoUrl, tagline. */
  branding: text('branding', { mode: 'json' }).notNull(),
  /** JSON: booking rules such as minimum notice and cancellation window. */
  settings: text('settings', { mode: 'json' }).notNull(),
  /** JSON: the public profile (about, contact, address, cover and gallery images). */
  profile: text('profile', { mode: 'json' })
    .notNull()
    .default(sql`'{}'`),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const branches = sqliteTable(
  'branches',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    timezone: text('timezone').notNull(),
    address: text('address'),
    phone: text('phone'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    /** Where the branch is. Country drives currency, tax and compliance defaults. */
    city: text('city'),
    region: text('region'),
    postalCode: text('postal_code'),
    country: text('country', { enum: ['US', 'GB', 'PK'] }),
    /** Prices at this branch are charged in this currency. Null means the business currency. */
    currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }),
    email: text('email'),
    mapUrl: text('map_url'),
    /** JSON list of { weekday, startMin, endMin }. Empty means the team's own hours decide. */
    openingHours: text('opening_hours', { mode: 'json' })
      .$type<{ weekday: number; startMin: number; endMin: number }[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Treatment rooms: at most this many visits at the same time. 0 means no limit. */
    rooms: integer('rooms').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    /** Tax shown to clients and used in reports, e.g. "VAT" at 2000 basis points (20%). */
    taxName: text('tax_name'),
    taxRateBps: integer('tax_rate_bps').notNull().default(0),
    taxNumber: text('tax_number'),
    pricesIncludeTax: integer('prices_include_tax', { mode: 'boolean' }).notNull().default(true),
    /** Which privacy rules apply to patient data here: hipaa, uk_gdpr, pk_pdpa or none. */
    compliance: text('compliance', { enum: ['hipaa', 'uk_gdpr', 'pk_pdpa', 'none'] })
      .notNull()
      .default('none'),
    /** Optional sender for this branch only, under the business's own WhatsApp and SMS accounts. */
    whatsappPhoneNumberId: text('whatsapp_phone_number_id'),
    smsFrom: text('sms_from'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('branches_tenant_idx').on(t.tenantId)],
);

/** A person who can sign in to a dashboard. One user may belong to several tenants. */
export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  /** Their own profile: a phone number and a photo (a /v1/media path), both optional. */
  phone: text('phone'),
  photoPath: text('photo_path'),
  createdAt: createdAt(),
});

/** Platform owners who use the Super Admin Portal. Never members of a business. */
export const platformAdmins = sqliteTable('platform_admins', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
});

export const memberships = sqliteTable(
  'memberships',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tenantId: tenantId(),
    role: text('role', { enum: ['owner', 'manager', 'receptionist', 'practitioner'] }).notNull(),
    /** JSON list of branch ids this person may see. Null means every branch. */
    branchIds: text('branch_ids', { mode: 'json' }).$type<string[] | null>(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.tenantId] })],
);

export const staff = sqliteTable(
  'staff',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    displayName: text('display_name').notNull(),
    title: text('title'),
    bio: text('bio'),
    /** Shown to clients on the booking site; a /v1/media path. */
    photoPath: text('photo_path'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('staff_tenant_idx').on(t.tenantId)],
);

export const staffHours = sqliteTable(
  'staff_hours',
  {
    id: id(),
    tenantId: tenantId(),
    staffId: text('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    weekday: integer('weekday').notNull(),
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull(),
  },
  (t) => [index('staff_hours_staff_idx').on(t.staffId)],
);

export const staffTimeOff = sqliteTable(
  'staff_time_off',
  {
    id: id(),
    tenantId: tenantId(),
    staffId: text('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
    startsAt: integer('starts_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    reason: text('reason'),
  },
  (t) => [index('staff_time_off_staff_idx').on(t.staffId, t.startsAt)],
);

export const services = sqliteTable(
  'services',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    description: text('description'),
    category: text('category'),
    durationMin: integer('duration_min').notNull(),
    bufferBeforeMin: integer('buffer_before_min').notNull().default(0),
    bufferAfterMin: integer('buffer_after_min').notNull().default(0),
    priceMinor: integer('price_minor').notNull(),
    currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }).notNull(),
    depositType: text('deposit_type', { enum: ['none', 'fixed', 'percent'] })
      .notNull()
      .default('none'),
    depositValue: integer('deposit_value').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('services_tenant_idx').on(t.tenantId)],
);

/** Which staff members can perform which service. */
export const serviceStaff = sqliteTable(
  'service_staff',
  {
    tenantId: tenantId(),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    staffId: text('staff_id')
      .notNull()
      .references(() => staff.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.staffId] })],
);

/**
 * A service's price or availability at one branch. No row means the branch offers the service
 * at its normal price (when the branch uses the business currency).
 */
export const serviceBranches = sqliteTable(
  'service_branches',
  {
    tenantId: tenantId(),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    offered: integer('offered', { mode: 'boolean' }).notNull().default(true),
    /** Price in the branch's currency. Null means the service's normal price. */
    priceMinor: integer('price_minor'),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.branchId] })],
);

export const clients = sqliteTable(
  'clients',
  {
    id: id(),
    tenantId: tenantId(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    marketingConsent: integer('marketing_consent', { mode: 'boolean' }).notNull().default(false),
    /** Encrypted with the tenant data key before saving. */
    notesEncrypted: text('notes_encrypted'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('clients_tenant_phone_idx').on(t.tenantId, t.phone),
    index('clients_tenant_email_idx').on(t.tenantId, t.email),
  ],
);

export const appointments = sqliteTable(
  'appointments',
  {
    id: id(),
    tenantId: tenantId(),
    branchId: text('branch_id')
      .notNull()
      .references(() => branches.id),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id),
    staffId: text('staff_id')
      .notNull()
      .references(() => staff.id),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id),
    /** The hold this booking came from; unique so a retried request cannot book twice. */
    holdId: text('hold_id').unique(),
    startsAt: integer('starts_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    /** Service time plus buffers; used for overlap checks. */
    blockedStart: integer('blocked_start').notNull(),
    blockedEnd: integer('blocked_end').notNull(),
    status: text('status', {
      enum: ['pending_payment', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'],
    }).notNull(),
    source: text('source', { enum: ['online', 'dashboard'] }).notNull(),
    priceMinor: integer('price_minor').notNull(),
    currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }).notNull(),
    paymentMethod: text('payment_method', {
      enum: ['pay_at_clinic', 'card', 'bank_transfer'],
    }).notNull(),
    /** What a promo code took off. `priceMinor` is already the discounted amount. */
    discountMinor: integer('discount_minor').notNull().default(0),
    promoCode: text('promo_code'),
    /** The package chosen, if the service has packages. The name is kept even if it changes. */
    packageId: text('package_id'),
    packageName: text('package_name'),
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('appointments_staff_time_idx').on(t.tenantId, t.staffId, t.startsAt),
    index('appointments_tenant_time_idx').on(t.tenantId, t.startsAt),
    index('appointments_branch_time_idx').on(t.tenantId, t.branchId, t.startsAt),
    index('appointments_client_idx').on(t.tenantId, t.clientId),
    // Used by the reminder cron, which scans upcoming confirmed bookings across tenants.
    index('appointments_status_time_idx').on(t.status, t.startsAt),
  ],
);

/** Append-only history of every change to a booking. */
export const appointmentEvents = sqliteTable(
  'appointment_events',
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: text('appointment_id')
      .notNull()
      .references(() => appointments.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    actorUserId: text('actor_user_id'),
    data: text('data', { mode: 'json' }),
    at: createdAt(),
  },
  (t) => [index('appointment_events_appt_idx').on(t.appointmentId)],
);

/** Tenant's own WhatsApp, SMS, email and payment credentials. `config_encrypted` is AES-GCM ciphertext. */
export const tenantIntegrations = sqliteTable(
  'tenant_integrations',
  {
    id: id(),
    tenantId: tenantId(),
    kind: text('kind', {
      enum: ['whatsapp', 'sms', 'email', 'stripe', 'safepay', 'payfast'],
    }).notNull(),
    configEncrypted: text('config_encrypted').notNull(),
    status: text('status', { enum: ['pending', 'active', 'failed'] })
      .notNull()
      .default('pending'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('tenant_integrations_kind_idx').on(t.tenantId, t.kind)],
);

/**
 * WhatsApp and SMS setup done for the business by the platform team ("we set it up for
 * you"). The business asks, the platform team enters the credentials and marks it live.
 */
export const notificationSetups = sqliteTable('notification_setups', {
  tenantId: text('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['requested', 'in_progress', 'live'] })
    .notNull()
    .default('requested'),
  /** What the business told us, as JSON: contact, numbers, languages, notes. */
  details: text('details', { mode: 'json' }).notNull(),
  requestedBy: text('requested_by').references(() => users.id, { onDelete: 'set null' }),
  /** A short note from the platform team the business can see, e.g. "Waiting for Meta review". */
  adminNote: text('admin_note'),
  requestedAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One browser or phone where a team member turned on notifications. */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: id(),
    tenantId: tenantId(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_idx').on(t.endpoint),
    index('push_subscriptions_tenant_idx').on(t.tenantId),
  ],
);

/** Delivery log for every message we try to send. */
export const notifications = sqliteTable(
  'notifications',
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: text('appointment_id'),
    channel: text('channel', { enum: ['whatsapp', 'sms', 'email', 'push'] }).notNull(),
    template: text('template').notNull(),
    recipient: text('recipient').notNull(),
    status: text('status', { enum: ['queued', 'sent', 'failed', 'skipped'] }).notNull(),
    providerRef: text('provider_ref'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_tenant_idx').on(t.tenantId, t.createdAt)],
);

/**
 * Addresses that hard-bounced or marked our email as spam, reported by Resend's webhook.
 * Shared by all businesses: one sending domain means one reputation. Nothing is sent to them.
 */
export const emailSuppressions = sqliteTable('email_suppressions', {
  /** Lower-case address. */
  email: text('email').primaryKey(),
  reason: text('reason', { enum: ['bounced', 'complained'] }).notNull(),
  /** What the receiving server said, e.g. "Mailbox does not exist". */
  detail: text('detail'),
  createdAt: createdAt(),
});

/** Who did what, when. Required for HIPAA and UK GDPR. Never updated or deleted by the app. */
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: id(),
    tenantId: text('tenant_id'),
    actorUserId: text('actor_user_id'),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    ip: text('ip'),
    /** Free-text reason, e.g. why a business was suspended. */
    note: text('note'),
    at: createdAt(),
  },
  (t) => [index('audit_logs_tenant_idx').on(t.tenantId, t.at)],
);

/** One attempt to collect money for a booking through the business's own payment account. */
export const payments = sqliteTable(
  'payments',
  {
    id: id(),
    tenantId: tenantId(),
    appointmentId: text('appointment_id')
      .notNull()
      .references(() => appointments.id, { onDelete: 'cascade' }),
    provider: text('provider', { enum: ['stripe', 'safepay', 'payfast'] }).notNull(),
    /** The gateway's id for this attempt, e.g. the Stripe Checkout Session id. */
    providerRef: text('provider_ref').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }).notNull(),
    status: text('status', { enum: ['pending', 'paid', 'expired', 'failed'] })
      .notNull()
      .default('pending'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('payments_provider_ref_idx').on(t.provider, t.providerRef),
    index('payments_appointment_idx').on(t.appointmentId),
  ],
);

/** Discount codes a business gives its clients. */
export const promotions = sqliteTable(
  'promotions',
  {
    id: id(),
    tenantId: tenantId(),
    /** Always upper case. */
    code: text('code').notNull(),
    discountType: text('discount_type', { enum: ['percent', 'fixed'] }).notNull(),
    value: integer('value').notNull(),
    startsAt: integer('starts_at'),
    endsAt: integer('ends_at'),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('promotions_tenant_code_idx').on(t.tenantId, t.code)],
);

/**
 * An offer or announcement a business sends to the clients who agreed to hear from it.
 * Each recipient's delivery is a row in `notifications` with template `campaign:<id>`.
 */
export const campaigns = sqliteTable(
  'campaigns',
  {
    id: id(),
    tenantId: tenantId(),
    /** Email subject, also the headline. */
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    promotionId: text('promotion_id').references(() => promotions.id, { onDelete: 'set null' }),
    audience: text('audience', { enum: ['all', 'recent', 'lapsed'] }).notNull(),
    /** Only clients who visited this branch. Null means every client. */
    branchId: text('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    /** JSON list of channels: email, sms. */
    channels: text('channels', { mode: 'json' }).$type<('email' | 'sms')[]>().notNull(),
    status: text('status', { enum: ['sending', 'sent', 'failed'] })
      .notNull()
      .default('sending'),
    /** How many clients matched when it was sent. */
    audienceSize: integer('audience_size').notNull().default(0),
    sentCount: integer('sent_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    finishedAt: integer('finished_at'),
  },
  (t) => [index('campaigns_tenant_idx').on(t.tenantId, t.createdAt)],
);

/**
 * What the platform sells: a plan's price per currency, its limits and switched-on features.
 * Prices are monthly, in minor units. A null limit means no limit.
 */
export const plans = sqliteTable('plans', {
  id: id(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  priceUsdMinor: integer('price_usd_minor').notNull().default(0),
  priceGbpMinor: integer('price_gbp_minor').notNull().default(0),
  pricePkrMinor: integer('price_pkr_minor').notNull().default(0),
  maxStaff: integer('max_staff'),
  maxBookingsPerMonth: integer('max_bookings_per_month'),
  maxBranches: integer('max_branches'),
  /** JSON: { onlinePayments, whatsapp, sms, promoCodes, reports, teamNotifications }. */
  features: text('features', { mode: 'json' }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Which plan a business is on, and where its subscription stands. One per business. */
export const subscriptions = sqliteTable('subscriptions', {
  tenantId: text('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  planId: text('plan_id')
    .notNull()
    .references(() => plans.id),
  status: text('status', { enum: ['trialing', 'active', 'past_due', 'cancelled'] }).notNull(),
  trialEndsAt: integer('trial_ends_at'),
  /** The day the paid period runs out; renewing moves it forward. */
  paidUntil: integer('paid_until'),
  note: text('note'),
  updatedAt: updatedAt(),
});

/** Money a business paid the platform (recorded by the platform team). */
export const subscriptionPayments = sqliteTable(
  'subscription_payments',
  {
    id: id(),
    tenantId: tenantId(),
    amountMinor: integer('amount_minor').notNull(),
    currency: text('currency', { enum: ['USD', 'GBP', 'PKR'] }).notNull(),
    method: text('method', {
      enum: ['bank_transfer', 'card', 'cash', 'stripe', 'payfast', 'other'],
    }).notNull(),
    reference: text('reference'),
    months: integer('months').notNull().default(1),
    paidAt: integer('paid_at').notNull(),
    note: text('note'),
    recordedBy: text('recorded_by'),
    createdAt: createdAt(),
  },
  (t) => [index('subscription_payments_tenant_idx').on(t.tenantId, t.paidAt)],
);

/** Platform-wide settings, one JSON row per key. */
export const platformSettings = sqliteTable('platform_settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).notNull(),
  updatedAt: updatedAt(),
});

/** A business asking the platform team for help. */
export const supportTickets = sqliteTable(
  'support_tickets',
  {
    id: id(),
    tenantId: tenantId(),
    subject: text('subject').notNull(),
    status: text('status', { enum: ['open', 'waiting', 'closed'] })
      .notNull()
      .default('open'),
    priority: text('priority', { enum: ['low', 'normal', 'high'] })
      .notNull()
      .default('normal'),
    createdByName: text('created_by_name').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('support_tickets_tenant_idx').on(t.tenantId, t.updatedAt),
    index('support_tickets_status_idx').on(t.status, t.updatedAt),
  ],
);

export const supportMessages = sqliteTable(
  'support_messages',
  {
    id: id(),
    ticketId: text('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    /** 'business' when the business wrote it, 'platform' for the platform team. */
    author: text('author', { enum: ['business', 'platform'] }).notNull(),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('support_messages_ticket_idx').on(t.ticketId, t.createdAt)],
);

/**
 * Options inside one service, e.g. "1 area", "2 areas", "Forehead lines". Each has its own
 * price and length. A service with packages is booked by picking one of them.
 */
export const servicePackages = sqliteTable(
  'service_packages',
  {
    id: id(),
    tenantId: tenantId(),
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    priceMinor: integer('price_minor').notNull(),
    durationMin: integer('duration_min').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [index('service_packages_service_idx').on(t.serviceId, t.sortOrder)],
);

/** Photos stored in R2. `serviceId` null means a business photo (cover or gallery). */
export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: id(),
    tenantId: tenantId(),
    serviceId: text('service_id').references(() => services.id, { onDelete: 'cascade' }),
    key: text('key').notNull().unique(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    alt: text('alt'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index('media_assets_tenant_idx').on(t.tenantId, t.serviceId, t.sortOrder)],
);

/**
 * A client's own account on one business's booking site. Optional: booking still works without
 * one. Linked to the client record made from their phone number.
 */
export const customerAccounts = sqliteTable(
  'customer_accounts',
  {
    id: id(),
    tenantId: tenantId(),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    passwordHash: text('password_hash').notNull(),
    photoPath: text('photo_path'),
    emailVerifiedAt: integer('email_verified_at'),
    lastLoginAt: integer('last_login_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('customer_accounts_tenant_email_idx').on(t.tenantId, t.email),
    index('customer_accounts_client_idx').on(t.clientId),
  ],
);

/** One-time links for email verification and password reset. Only a hash of the token is kept. */
export const customerTokens = sqliteTable(
  'customer_tokens',
  {
    id: id(),
    tenantId: tenantId(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccounts.id, { onDelete: 'cascade' }),
    purpose: text('purpose', { enum: ['verify', 'reset'] }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    createdAt: createdAt(),
  },
  (t) => [index('customer_tokens_account_idx').on(t.accountId, t.purpose)],
);

/*
 * Patient records. Note bodies and prescriptions are encrypted before saving; photos live in
 * private storage and are only served to signed-in staff who may read records.
 */
export const clinicalNotes = sqliteTable(
  'clinical_notes',
  {
    id: id(),
    tenantId: tenantId(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    /** The branch where this was written; records themselves are shared by every branch. */
    branchId: text('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    appointmentId: text('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    authorUserId: text('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    authorName: text('author_name').notNull(),
    bodyEncrypted: text('body_encrypted').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('clinical_notes_client_idx').on(t.tenantId, t.clientId, t.createdAt)],
);

export const recordPhotos = sqliteTable(
  'record_photos',
  {
    id: id(),
    tenantId: tenantId(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    /** The branch where this was written; records themselves are shared by every branch. */
    branchId: text('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    appointmentId: text('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    /** Key in private storage; never under the public media prefix. */
    storageKey: text('storage_key').notNull(),
    caption: text('caption'),
    authorUserId: text('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    authorName: text('author_name').notNull(),
    /** The patient agreed to the photo being taken and kept. */
    consentAt: integer('consent_at').notNull(),
    takenAt: createdAt(),
  },
  (t) => [index('record_photos_client_idx').on(t.tenantId, t.clientId, t.takenAt)],
);

export const prescriptions = sqliteTable(
  'prescriptions',
  {
    id: id(),
    tenantId: tenantId(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    /** The branch where this was written; records themselves are shared by every branch. */
    branchId: text('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    appointmentId: text('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    prescriberUserId: text('prescriber_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    prescriberName: text('prescriber_name').notNull(),
    prescriberTitle: text('prescriber_title'),
    /** Medicines, advice and follow-up date as encrypted JSON. */
    dataEncrypted: text('data_encrypted').notNull(),
    followUpOn: text('follow_up_on'),
    createdAt: createdAt(),
  },
  (t) => [index('prescriptions_client_idx').on(t.tenantId, t.clientId, t.createdAt)],
);

/** One per business: the letterhead and spacing used when printing prescriptions. */
export const prescriptionDesigns = sqliteTable('prescription_designs', {
  tenantId: text('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  letterheadKey: text('letterhead_key'),
  letterheadType: text('letterhead_type'),
  letterheadName: text('letterhead_name'),
  letterheadAt: integer('letterhead_at'),
  marginTopMm: integer('margin_top_mm').notNull().default(45),
  marginBottomMm: integer('margin_bottom_mm').notNull().default(25),
  marginSideMm: integer('margin_side_mm').notNull().default(18),
  doctorLine: text('doctor_line'),
  footer: text('footer'),
  updatedAt: updatedAt(),
});

/*
 * Client forms: consent, medical history, preparation and aftercare. Each business writes its
 * own. A form's wording is versioned; signed copies point at the exact version the client read,
 * and their answers and signature are encrypted before saving.
 */
export const formTemplates = sqliteTable(
  'form_templates',
  {
    id: id(),
    tenantId: tenantId(),
    kind: text('kind', { enum: ['consent', 'medical', 'preparation', 'aftercare'] }).notNull(),
    title: text('title').notNull(),
    /** Our starter template it was copied from, if any. */
    starter: text('starter'),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    /** JSON array of service ids, or null for every service. */
    serviceIds: text('service_ids', { mode: 'json' }).$type<string[] | null>(),
    /** JSON array of branch ids, or null for every branch. */
    branchIds: text('branch_ids', { mode: 'json' }).$type<string[] | null>(),
    /** Null: once per visit. Otherwise one signed copy lasts this many days. */
    validForDays: integer('valid_for_days'),
    /** Signed copies of versions older than this no longer count. */
    minVersion: integer('min_version').notNull().default(1),
    currentVersion: integer('current_version').notNull().default(1),
    currentVersionId: text('current_version_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('form_templates_tenant_idx').on(t.tenantId, t.active)],
);

/** Every published wording of a form, never changed once written. */
export const formVersions = sqliteTable(
  'form_versions',
  {
    id: id(),
    tenantId: tenantId(),
    templateId: text('template_id')
      .notNull()
      .references(() => formTemplates.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    /** Title, intro, fields and signature setting as JSON. */
    content: text('content', { mode: 'json' }).notNull(),
    createdByUserId: text('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('form_versions_template_idx').on(t.templateId, t.version)],
);

/** A filled-in, signed form. Never deleted by the app; a mistake is voided with a reason. */
export const formSubmissions = sqliteTable(
  'form_submissions',
  {
    id: id(),
    tenantId: tenantId(),
    clientId: text('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    templateId: text('template_id')
      .notNull()
      .references(() => formTemplates.id),
    versionId: text('version_id')
      .notNull()
      .references(() => formVersions.id),
    version: integer('version').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    appointmentId: text('appointment_id').references(() => appointments.id, {
      onDelete: 'set null',
    }),
    branchId: text('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    signerName: text('signer_name').notNull(),
    answersEncrypted: text('answers_encrypted').notNull(),
    signatureEncrypted: text('signature_encrypted'),
    via: text('via', { enum: ['client', 'staff'] }).notNull(),
    staffUserId: text('staff_user_id').references(() => users.id, { onDelete: 'set null' }),
    ip: text('ip'),
    userAgent: text('user_agent'),
    /** SHA-256 of the wording, answers and signature, for proof the record was not changed. */
    fingerprint: text('fingerprint').notNull(),
    submittedAt: createdAt(),
    voidedAt: integer('voided_at'),
    voidedByUserId: text('voided_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    voidedByName: text('voided_by_name'),
    voidReason: text('void_reason'),
  },
  (t) => [
    index('form_submissions_client_idx').on(t.tenantId, t.clientId, t.submittedAt),
    index('form_submissions_appointment_idx').on(t.tenantId, t.appointmentId),
  ],
);
