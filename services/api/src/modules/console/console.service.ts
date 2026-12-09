import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  like,
  lt,
  max,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  complianceByCountry,
  currencyByCountry,
  defaultBranding,
  defaultTenantSettings,
  planFeaturesSchema,
  allFeatures,
  planPrice,
  type AddTenantUserInput,
  type AuditEntry,
  type AuditQuery,
  type BillingOverview,
  type CreateTenantInput,
  type Currency,
  type Plan,
  type PlanInput,
  type PlatformAdmin,
  type RecordPaymentInput,
  type Role,
  type Subscription,
  type SubscriptionInput,
  type SubscriptionPayment,
  type SubscriptionStatus,
  type TenantUser,
} from '@platform/contracts';
import {
  auditLogs,
  branches,
  memberships,
  plans,
  platformAdmins,
  subscriptionPayments,
  subscriptions,
  tenants,
  users,
  type Database,
} from '@platform/db';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { hashPassword } from '../../lib/password';
import { findTenantBySlug } from '../tenants/tenants.repository';
import { readSettings } from './entitlements';

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
const isoOrNull = (ms: number | null) => (ms === null ? null : iso(ms));

/** A readable one-time password: 4 groups of 4 from an alphabet with no look-alike characters. */
export const temporaryPassword = () => {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4)).join('-');
};

export interface Actor {
  adminId: string;
  ip: string | null;
}

export const audit = (
  db: Database,
  actor: Actor,
  action: string,
  entity: string,
  entityId: string | null,
  tenantId: string | null,
  note: string | null = null,
) =>
  db.insert(auditLogs).values({
    id: newId(),
    tenantId,
    actorUserId: actor.adminId,
    action,
    entity,
    entityId,
    note,
    ip: actor.ip,
  });

/* -------------------------------------------------------------------------- */
/* Plans                                                                      */
/* -------------------------------------------------------------------------- */

type PlanRow = typeof plans.$inferSelect;
const toPlan = (row: PlanRow, businesses: number): Plan => ({
  id: row.id,
  code: row.code,
  name: row.name,
  description: row.description,
  priceUsdMinor: row.priceUsdMinor,
  priceGbpMinor: row.priceGbpMinor,
  pricePkrMinor: row.pricePkrMinor,
  maxStaff: row.maxStaff,
  maxBookingsPerMonth: row.maxBookingsPerMonth,
  maxBranches: row.maxBranches,
  features: planFeaturesSchema.catch(allFeatures).parse(row.features),
  active: row.active,
  sortOrder: row.sortOrder,
  businesses,
});

export const listPlans = async (db: Database): Promise<Plan[]> => {
  const [rows, counts] = await Promise.all([
    db.select().from(plans).orderBy(asc(plans.sortOrder), asc(plans.name)).all(),
    db
      .select({ planId: subscriptions.planId, n: count() })
      .from(subscriptions)
      .where(ne(subscriptions.status, 'cancelled'))
      .groupBy(subscriptions.planId)
      .all(),
  ]);
  return rows.map((row) => toPlan(row, counts.find((c) => c.planId === row.id)?.n ?? 0));
};

const isDuplicate = (error: unknown) =>
  String(error).includes('UNIQUE') ||
  String((error as { cause?: unknown })?.cause).includes('UNIQUE');

export const savePlan = async (
  db: Database,
  actor: Actor,
  id: string | null,
  input: PlanInput,
): Promise<Plan> => {
  const planId = id ?? newId();
  try {
    if (id) {
      const existing = await db.select({ id: plans.id }).from(plans).where(eq(plans.id, id)).get();
      if (!existing) throw notFound('Plan');
      await db.batch([
        db
          .update(plans)
          .set({ ...input, updatedAt: Date.now() })
          .where(eq(plans.id, id)),
        audit(db, actor, 'platform.plan_updated', 'plan', id, null, input.name),
      ]);
    } else {
      await db.batch([
        db.insert(plans).values({ id: planId, ...input }),
        audit(db, actor, 'platform.plan_created', 'plan', planId, null, input.name),
      ]);
    }
  } catch (error) {
    if (isDuplicate(error)) throw new AppError('VALIDATION_FAILED', 'Another plan uses this code');
    throw error;
  }
  const plan = (await listPlans(db)).find((p) => p.id === planId);
  if (!plan) throw notFound('Plan');
  return plan;
};

/** Plans in use cannot be deleted; switch them off instead so nobody new can pick them. */
export const deletePlan = async (db: Database, actor: Actor, id: string) => {
  const inUse = await db
    .select({ n: count() })
    .from(subscriptions)
    .where(eq(subscriptions.planId, id))
    .get();
  if ((inUse?.n ?? 0) > 0) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Businesses are on this plan. Move them to another plan or switch this one off.',
    );
  }
  const settings = await readSettings(db);
  if (settings.defaultPlanId === id) {
    throw new AppError(
      'VALIDATION_FAILED',
      'New businesses start on this plan. Pick another default first.',
    );
  }
  const existing = await db.select({ name: plans.name }).from(plans).where(eq(plans.id, id)).get();
  if (!existing) throw notFound('Plan');
  await db.batch([
    db.delete(plans).where(eq(plans.id, id)),
    audit(db, actor, 'platform.plan_deleted', 'plan', id, null, existing.name),
  ]);
};

/* -------------------------------------------------------------------------- */
/* Subscriptions and payments                                                 */
/* -------------------------------------------------------------------------- */

export const loadSubscription = async (
  db: Database,
  tenantId: string,
): Promise<Subscription | null> => {
  const row = await db
    .select({
      planId: subscriptions.planId,
      status: subscriptions.status,
      trialEndsAt: subscriptions.trialEndsAt,
      paidUntil: subscriptions.paidUntil,
      note: subscriptions.note,
      planName: plans.name,
      priceUsdMinor: plans.priceUsdMinor,
      priceGbpMinor: plans.priceGbpMinor,
      pricePkrMinor: plans.pricePkrMinor,
      currency: tenants.currency,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .innerJoin(tenants, eq(tenants.id, subscriptions.tenantId))
    .where(eq(subscriptions.tenantId, tenantId))
    .get();
  if (!row) return null;
  return {
    planId: row.planId,
    planName: row.planName,
    status: row.status,
    trialEndsAt: isoOrNull(row.trialEndsAt),
    paidUntil: isoOrNull(row.paidUntil),
    note: row.note,
    priceMinor: planPrice(row, row.currency),
    currency: row.currency,
  };
};

const requireSubscription = async (db: Database, tenantId: string) => {
  const subscription = await loadSubscription(db, tenantId);
  if (!subscription) throw notFound('Subscription');
  return subscription;
};

const requireTenant = async (db: Database, tenantId: string) => {
  const tenant = await db
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug, currency: tenants.currency })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .get();
  if (!tenant) throw notFound('Business');
  return tenant;
};

export const setSubscription = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  input: SubscriptionInput,
): Promise<Subscription> => {
  await requireTenant(db, tenantId);
  const plan = await db
    .select({ name: plans.name })
    .from(plans)
    .where(eq(plans.id, input.planId))
    .get();
  if (!plan) throw notFound('Plan');
  const values = {
    planId: input.planId,
    status: input.status,
    trialEndsAt: input.trialEndsAt ? Date.parse(input.trialEndsAt) : null,
    paidUntil: input.paidUntil ? Date.parse(input.paidUntil) : null,
    note: input.note,
    updatedAt: Date.now(),
  };
  await db.batch([
    db
      .insert(subscriptions)
      .values({ tenantId, ...values })
      .onConflictDoUpdate({ target: subscriptions.tenantId, set: values }),
    audit(
      db,
      actor,
      'platform.subscription_changed',
      'subscription',
      tenantId,
      tenantId,
      `${plan.name}, ${input.status.replace('_', ' ')}`,
    ),
  ]);
  return requireSubscription(db, tenantId);
};

/** Adds whole calendar months, keeping the day of the month where it exists. */
export const addMonths = (ms: number, months: number) => {
  const d = new Date(ms);
  const target = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes()),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.getTime();
};

/** Records money received and moves the paid period forward from whichever is later: now or the old end. */
export const recordPayment = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  input: RecordPaymentInput,
  nowMs = Date.now(),
): Promise<Subscription> => {
  const tenant = await requireTenant(db, tenantId);
  const current = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.tenantId, tenantId))
    .get();
  if (!current) {
    throw new AppError(
      'VALIDATION_FAILED',
      'Put this business on a plan before recording a payment',
    );
  }
  const from = Math.max(nowMs, current.paidUntil ?? 0);
  const paidUntil = addMonths(from, input.months);
  await db.batch([
    db.insert(subscriptionPayments).values({
      id: newId(),
      tenantId,
      amountMinor: input.amountMinor,
      currency: tenant.currency,
      method: input.method,
      reference: input.reference,
      months: input.months,
      paidAt: Date.parse(input.paidAt),
      note: input.note,
      recordedBy: actor.adminId,
    }),
    db
      .update(subscriptions)
      .set({ status: 'active', paidUntil, trialEndsAt: null, updatedAt: nowMs })
      .where(eq(subscriptions.tenantId, tenantId)),
    audit(
      db,
      actor,
      'platform.payment_recorded',
      'subscription',
      tenantId,
      tenantId,
      `${input.months} month${input.months === 1 ? '' : 's'}`,
    ),
  ]);
  return requireSubscription(db, tenantId);
};

export const listPayments = async (
  db: Database,
  filter: { tenantId?: string; limit?: number },
): Promise<SubscriptionPayment[]> => {
  const rows = await db
    .select({
      payment: subscriptionPayments,
      tenantName: tenants.name,
      recordedBy: platformAdmins.name,
    })
    .from(subscriptionPayments)
    .innerJoin(tenants, eq(tenants.id, subscriptionPayments.tenantId))
    .leftJoin(platformAdmins, eq(platformAdmins.id, subscriptionPayments.recordedBy))
    .where(filter.tenantId ? eq(subscriptionPayments.tenantId, filter.tenantId) : undefined)
    .orderBy(desc(subscriptionPayments.paidAt))
    .limit(filter.limit ?? 100)
    .all();
  return rows.map(({ payment, tenantName, recordedBy }) => ({
    id: payment.id,
    tenantId: payment.tenantId,
    tenantName,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    method: payment.method,
    reference: payment.reference,
    months: payment.months,
    paidAt: iso(payment.paidAt),
    note: payment.note,
    recordedBy,
  }));
};

const monthKey = (ms: number) => new Date(ms).toISOString().slice(0, 7);

export const billingOverview = async (
  db: Database,
  nowMs = Date.now(),
): Promise<BillingOverview> => {
  const sixMonthsAgo = addMonths(
    Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), 1),
    -5,
  );
  const [subs, payments, recent] = await Promise.all([
    db
      .select({
        status: subscriptions.status,
        trialEndsAt: subscriptions.trialEndsAt,
        paidUntil: subscriptions.paidUntil,
        currency: tenants.currency,
        priceUsdMinor: plans.priceUsdMinor,
        priceGbpMinor: plans.priceGbpMinor,
        pricePkrMinor: plans.pricePkrMinor,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .innerJoin(tenants, eq(tenants.id, subscriptions.tenantId))
      .all(),
    db
      .select({
        paidAt: subscriptionPayments.paidAt,
        currency: subscriptionPayments.currency,
        amountMinor: subscriptionPayments.amountMinor,
      })
      .from(subscriptionPayments)
      .where(gte(subscriptionPayments.paidAt, sixMonthsAgo))
      .all(),
    listPayments(db, { limit: 8 }),
  ]);

  const mrr: Record<Currency, number> = { USD: 0, GBP: 0, PKR: 0 };
  const counts: Record<SubscriptionStatus, number> = {
    trialing: 0,
    active: 0,
    past_due: 0,
    cancelled: 0,
  };
  let trialsEndingSoon = 0;
  let overdue = 0;
  for (const sub of subs) {
    counts[sub.status] += 1;
    if (sub.status === 'active') mrr[sub.currency] += planPrice(sub, sub.currency);
    if (
      sub.status === 'trialing' &&
      sub.trialEndsAt !== null &&
      sub.trialEndsAt < nowMs + 7 * DAY_MS
    )
      trialsEndingSoon += 1;
    if (
      sub.status === 'past_due' ||
      (sub.status === 'active' && sub.paidUntil !== null && sub.paidUntil < nowMs)
    )
      overdue += 1;
  }

  const monthly = Array.from({ length: 6 }, (_, i) => ({
    month: monthKey(addMonths(sixMonthsAgo, i)),
    totals: { USD: 0, GBP: 0, PKR: 0 } as Record<Currency, number>,
  }));
  for (const p of payments) {
    const bucket = monthly.find((m) => m.month === monthKey(p.paidAt));
    if (bucket) bucket.totals[p.currency] += p.amountMinor;
  }
  return { mrr, counts, trialsEndingSoon, overdue, monthly, recent };
};

/* -------------------------------------------------------------------------- */
/* Business accounts                                                          */
/* -------------------------------------------------------------------------- */

/** Starts a business on a plan: a trial when trialDays > 0, otherwise active straight away. */
export const startSubscription = (
  db: Database,
  tenantId: string,
  planId: string,
  trialDays: number,
  nowMs = Date.now(),
) =>
  db.insert(subscriptions).values({
    tenantId,
    planId,
    status: trialDays > 0 ? 'trialing' : 'active',
    trialEndsAt: trialDays > 0 ? nowMs + trialDays * DAY_MS : null,
  });

export const createTenant = async (
  db: Database,
  actor: Actor,
  input: CreateTenantInput,
): Promise<{ tenantId: string; temporaryPassword: string | null }> => {
  if (await findTenantBySlug(db, input.slug)) {
    throw new AppError('SLUG_TAKEN', 'That web address is already in use. Try another one.');
  }
  const settings = await readSettings(db);
  const planId = input.planId ?? settings.defaultPlanId;
  if (planId) {
    const plan = await db.select({ id: plans.id }).from(plans).where(eq(plans.id, planId)).get();
    if (!plan) throw notFound('Plan');
  }

  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.ownerEmail))
    .get();
  const tenantId = newId();
  const userId = existingUser?.id ?? newId();
  const password = existingUser ? null : temporaryPassword();

  await db.batch([
    db.insert(tenants).values({
      id: tenantId,
      slug: input.slug,
      name: input.businessName,
      country: input.country,
      currency: currencyByCountry[input.country],
      branding: defaultBranding,
      settings: defaultTenantSettings,
    }),
    db.insert(branches).values({
      id: newId(),
      tenantId,
      name: input.businessName,
      timezone: input.timezone,
      isDefault: true,
      country: input.country,
      currency: currencyByCountry[input.country],
      compliance: complianceByCountry[input.country],
      updatedAt: Date.now(),
    }),
    ...(password
      ? [
          db.insert(users).values({
            id: userId,
            email: input.ownerEmail,
            name: input.ownerName,
            passwordHash: await hashPassword(password),
          }),
        ]
      : []),
    db.insert(memberships).values({ userId, tenantId, role: 'owner' }),
    ...(planId ? [startSubscription(db, tenantId, planId, input.trialDays)] : []),
    audit(db, actor, 'platform.tenant_created', 'tenant', tenantId, tenantId, input.businessName),
  ]);
  return { tenantId, temporaryPassword: password };
};

export const updateTenant = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  input: { name: string; slug: string },
) => {
  const tenant = await requireTenant(db, tenantId);
  if (input.slug !== tenant.slug) {
    const taken = await findTenantBySlug(db, input.slug);
    if (taken)
      throw new AppError('SLUG_TAKEN', 'That web address is already in use. Try another one.');
  }
  const changes = [
    input.name !== tenant.name ? `name: ${tenant.name} to ${input.name}` : null,
    input.slug !== tenant.slug ? `address: ${tenant.slug} to ${input.slug}` : null,
  ].filter(Boolean);
  if (changes.length === 0) return;
  await db.batch([
    db
      .update(tenants)
      .set({ name: input.name, slug: input.slug, updatedAt: Date.now() })
      .where(eq(tenants.id, tenantId)),
    audit(db, actor, 'platform.tenant_updated', 'tenant', tenantId, tenantId, changes.join('; ')),
  ]);
};

/**
 * Deletes a business and everything it owns. The caller must type the business's web
 * address to confirm. Staff accounts that belong to no other business are removed too.
 * Audit entries stay, so the history of what happened is kept.
 */
export const deleteTenant = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  confirmSlug: string,
) => {
  const tenant = await requireTenant(db, tenantId);
  if (confirmSlug.trim().toLowerCase() !== tenant.slug) {
    throw new AppError('VALIDATION_FAILED', 'Type the business web address exactly to confirm');
  }
  const members = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(eq(memberships.tenantId, tenantId))
    .all();
  const memberIds = members.map((m) => m.userId);
  const shared = memberIds.length
    ? await db
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(inArray(memberships.userId, memberIds), ne(memberships.tenantId, tenantId)))
        .all()
    : [];
  const orphanIds = memberIds.filter((id) => !shared.some((s) => s.userId === id));

  await db.batch([
    db.delete(tenants).where(eq(tenants.id, tenantId)),
    ...(orphanIds.length ? [db.delete(users).where(inArray(users.id, orphanIds))] : []),
    audit(
      db,
      actor,
      'platform.tenant_deleted',
      'tenant',
      tenantId,
      tenantId,
      `${tenant.name} (${tenant.slug})`,
    ),
  ]);
};

/* -------------------------------------------------------------------------- */
/* People in a business                                                       */
/* -------------------------------------------------------------------------- */

export const listTenantUsers = async (db: Database, tenantId: string): Promise<TenantUser[]> => {
  await requireTenant(db, tenantId);
  const [rows, logins] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: memberships.role,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.tenantId, tenantId))
      .orderBy(asc(memberships.createdAt))
      .all(),
    db
      .select({ userId: auditLogs.actorUserId, last: max(auditLogs.at) })
      .from(auditLogs)
      .where(and(eq(auditLogs.tenantId, tenantId), eq(auditLogs.action, 'user.login')))
      .groupBy(auditLogs.actorUserId)
      .all(),
  ]);
  const roleOrder: Role[] = ['owner', 'manager', 'receptionist', 'practitioner'];
  return rows
    .map((row) => {
      const last = logins.find((l) => l.userId === row.id)?.last ?? null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        lastLoginAt: last ? iso(last) : null,
        joinedAt: iso(row.joinedAt),
      };
    })
    .sort((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role));
};

export const addTenantUser = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  input: AddTenantUserInput,
): Promise<{ temporaryPassword: string | null }> => {
  await requireTenant(db, tenantId);
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .get();
  if (existing) {
    const member = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, existing.id), eq(memberships.tenantId, tenantId)))
      .get();
    if (member) throw new AppError('EMAIL_TAKEN', 'This person is already on the team');
  }
  const userId = existing?.id ?? newId();
  const password = existing ? null : temporaryPassword();
  const join = [
    db.insert(memberships).values({ userId, tenantId, role: input.role }),
    audit(
      db,
      actor,
      'platform.user_added',
      'user',
      userId,
      tenantId,
      `${input.email} as ${input.role}`,
    ),
  ] as const;
  if (password) {
    const passwordHash = await hashPassword(password);
    await db.batch([
      db.insert(users).values({ id: userId, email: input.email, name: input.name, passwordHash }),
      ...join,
    ]);
  } else {
    await db.batch(join);
  }
  return { temporaryPassword: password };
};

const requireMember = async (db: Database, tenantId: string, userId: string) => {
  const member = await db
    .select({ role: memberships.role, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
    .get();
  if (!member) throw notFound('Team member');
  return member;
};

const ownerCount = async (db: Database, tenantId: string) =>
  (
    await db
      .select({ n: count() })
      .from(memberships)
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, 'owner')))
      .get()
  )?.n ?? 0;

export const changeTenantUserRole = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  userId: string,
  role: Role,
) => {
  const member = await requireMember(db, tenantId, userId);
  if (member.role === role) return;
  if (member.role === 'owner' && (await ownerCount(db, tenantId)) <= 1) {
    throw new AppError(
      'VALIDATION_FAILED',
      'A business needs at least one owner. Make someone else owner first.',
    );
  }
  await db.batch([
    db
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId))),
    audit(
      db,
      actor,
      'platform.user_role_changed',
      'user',
      userId,
      tenantId,
      `${member.email}: ${member.role} to ${role}`,
    ),
  ]);
};

export const removeTenantUser = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  userId: string,
) => {
  const member = await requireMember(db, tenantId, userId);
  if (member.role === 'owner' && (await ownerCount(db, tenantId)) <= 1) {
    throw new AppError(
      'VALIDATION_FAILED',
      'A business needs at least one owner. Make someone else owner first.',
    );
  }
  await db.batch([
    db
      .delete(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId))),
    audit(db, actor, 'platform.user_removed', 'user', userId, tenantId, member.email),
  ]);
};

export const resetTenantUserPassword = async (
  db: Database,
  actor: Actor,
  tenantId: string,
  userId: string,
) => {
  const member = await requireMember(db, tenantId, userId);
  const password = temporaryPassword();
  await db.batch([
    db
      .update(users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(users.id, userId)),
    audit(db, actor, 'platform.password_reset', 'user', userId, tenantId, member.email),
  ]);
  return { temporaryPassword: password };
};

/** The owner a platform admin signs in as. The first owner by join date. */
export const findOwner = async (db: Database, tenantId: string) =>
  db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, 'owner')))
    .orderBy(asc(memberships.createdAt))
    .get();

/* -------------------------------------------------------------------------- */
/* Audit log and platform team                                                */
/* -------------------------------------------------------------------------- */

export const auditTrail = async (db: Database, query: AuditQuery): Promise<AuditEntry[]> => {
  const filters: SQL[] = [];
  if (query.tenantId) filters.push(eq(auditLogs.tenantId, query.tenantId));
  if (query.action) filters.push(like(auditLogs.action, `${query.action}%`));
  if (query.before) filters.push(lt(auditLogs.at, Date.parse(query.before)));
  const rows = await db
    .select({
      id: auditLogs.id,
      at: auditLogs.at,
      action: auditLogs.action,
      tenantId: auditLogs.tenantId,
      tenantName: tenants.name,
      entity: auditLogs.entity,
      entityId: auditLogs.entityId,
      note: auditLogs.note,
      ip: auditLogs.ip,
      admin: platformAdmins.name,
      user: users.name,
    })
    .from(auditLogs)
    .leftJoin(tenants, eq(tenants.id, auditLogs.tenantId))
    .leftJoin(platformAdmins, eq(platformAdmins.id, auditLogs.actorUserId))
    .leftJoin(users, eq(users.id, auditLogs.actorUserId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(auditLogs.at), desc(auditLogs.id))
    .limit(100)
    .all();
  return rows.map((row) => ({
    id: row.id,
    at: iso(row.at),
    action: row.action,
    tenantId: row.tenantId,
    tenantName: row.tenantName,
    actorName: row.admin ?? row.user,
    entity: row.entity,
    entityId: row.entityId,
    note: row.note,
    ip: row.ip,
  }));
};

export const listPlatformAdmins = async (db: Database): Promise<PlatformAdmin[]> => {
  const rows = await db
    .select({
      id: platformAdmins.id,
      name: platformAdmins.name,
      email: platformAdmins.email,
      createdAt: platformAdmins.createdAt,
    })
    .from(platformAdmins)
    .orderBy(asc(platformAdmins.createdAt))
    .all();
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt) }));
};

export const addPlatformAdmin = async (
  db: Database,
  actor: Actor,
  input: { name: string; email: string },
) => {
  const existing = await db
    .select({ id: platformAdmins.id })
    .from(platformAdmins)
    .where(eq(platformAdmins.email, input.email))
    .get();
  if (existing) throw new AppError('EMAIL_TAKEN', 'This person is already a platform admin');
  const id = newId();
  const password = temporaryPassword();
  await db.batch([
    db.insert(platformAdmins).values({
      id,
      email: input.email,
      name: input.name,
      passwordHash: await hashPassword(password),
    }),
    audit(db, actor, 'platform.admin_added', 'platform_admin', id, null, input.email),
  ]);
  return { temporaryPassword: password };
};

export const removePlatformAdmin = async (db: Database, actor: Actor, id: string) => {
  if (id === actor.adminId) throw new AppError('VALIDATION_FAILED', 'You cannot remove yourself');
  const admin = await db
    .select({ email: platformAdmins.email })
    .from(platformAdmins)
    .where(eq(platformAdmins.id, id))
    .get();
  if (!admin) throw notFound('Platform admin');
  await db.batch([
    db.delete(platformAdmins).where(eq(platformAdmins.id, id)),
    audit(db, actor, 'platform.admin_removed', 'platform_admin', id, null, admin.email),
  ]);
};

export const tenantGrowth = async (db: Database, nowMs = Date.now()) => {
  const start = addMonths(
    Date.UTC(new Date(nowMs).getUTCFullYear(), new Date(nowMs).getUTCMonth(), 1),
    -5,
  );
  const rows = await db
    .select({
      month: sql<string>`strftime('%Y-%m', ${tenants.createdAt} / 1000, 'unixepoch')`,
      n: count(),
    })
    .from(tenants)
    .where(gte(tenants.createdAt, start))
    .groupBy(sql`1`)
    .all();
  return Array.from({ length: 6 }, (_, i) => {
    const month = monthKey(addMonths(start, i));
    return { month, n: rows.find((r) => r.month === month)?.n ?? 0 };
  });
};
