import { and, count, eq, gte, inArray, isNull, max, or, sql } from 'drizzle-orm';
import {
  clientPortalUrl,
  type Customer,
  type CustomerAccountsOverview,
  type CustomerSession,
  type CustomerSignupInput,
} from '@platform/contracts';
import {
  appointments,
  clients,
  customerAccounts,
  customerTokens,
  type Database,
} from '@platform/db';
import type { Env, TenantContext } from '../../env';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../../lib/password';
import { issueCustomerToken } from '../../lib/tokens';
import { upsertClient } from '../clients/clients.repository';

const DAY = 86_400_000;
const VERIFY_LIFETIME = 3 * DAY;
const RESET_LIFETIME = 3_600_000;

type AccountRow = typeof customerAccounts.$inferSelect;

const toCustomer = (row: AccountRow): Customer => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  photo: row.photoPath,
  emailVerified: row.emailVerifiedAt !== null,
  createdAt: new Date(row.createdAt).toISOString(),
});

const sha256 = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

const session = async (env: Env, row: AccountRow): Promise<CustomerSession> => {
  const { token, expiresAt } = await issueCustomerToken(
    { accountId: row.id, tenantId: row.tenantId },
    env.JWT_SECRET,
  );
  return { accessToken: token, expiresAt, customer: toCustomer(row) };
};

export const findAccount = async (db: Database, tenantId: string, accountId: string) =>
  db
    .select()
    .from(customerAccounts)
    .where(and(eq(customerAccounts.tenantId, tenantId), eq(customerAccounts.id, accountId)))
    .get();

/** Makes a one-time link and queues the email that carries it. */
const sendLink = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  account: AccountRow,
  purpose: 'verify' | 'reset',
) => {
  const token = randomToken();
  const now = Date.now();
  await db.insert(customerTokens).values({
    id: newId(),
    tenantId: tenant.id,
    accountId: account.id,
    purpose,
    tokenHash: await sha256(token),
    expiresAt: now + (purpose === 'verify' ? VERIFY_LIFETIME : RESET_LIFETIME),
    createdAt: now,
  });
  const path = purpose === 'verify' ? '/account/verify' : '/account/reset';
  const base = clientPortalUrl(env.CLIENT_PORTAL_URL, tenant.slug, path);
  const link = `${base}${base.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
  await env.NOTIFICATIONS.send({
    type: 'account.email',
    tenantId: tenant.id,
    purpose,
    to: account.email,
    name: account.name,
    link,
  });
};

export const signUpCustomer = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  input: CustomerSignupInput,
): Promise<CustomerSession> => {
  const taken = await db
    .select({ id: customerAccounts.id })
    .from(customerAccounts)
    .where(and(eq(customerAccounts.tenantId, tenant.id), eq(customerAccounts.email, input.email)))
    .get();
  if (taken) {
    throw new AppError(
      'EMAIL_TAKEN',
      'An account with this email already exists. Sign in, or reset your password.',
    );
  }
  const clientId = await upsertClient(db, tenant.id, {
    name: input.name,
    email: input.email,
    phone: input.phone,
    marketingConsent: input.marketingConsent,
  });
  const now = Date.now();
  const row = await db
    .insert(customerAccounts)
    .values({
      id: newId(),
      tenantId: tenant.id,
      clientId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      passwordHash: await hashPassword(input.password),
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();
  await sendLink(db, env, tenant, row, 'verify');
  return session(env, row);
};

export const logInCustomer = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  input: { email: string; password: string },
): Promise<CustomerSession> => {
  const row = await db
    .select()
    .from(customerAccounts)
    .where(and(eq(customerAccounts.tenantId, tenant.id), eq(customerAccounts.email, input.email)))
    .get();
  // The hash is always checked, so a wrong email takes as long as a wrong password.
  const ok = await verifyPassword(input.password, row?.passwordHash ?? DUMMY_HASH);
  if (!row || !ok) throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect');
  const now = Date.now();
  await db
    .update(customerAccounts)
    .set({ lastLoginAt: now })
    .where(eq(customerAccounts.id, row.id));
  return session(env, { ...row, lastLoginAt: now });
};

/** Always answers the same way, so it cannot be used to find out who has an account. */
export const requestPasswordReset = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  email: string,
) => {
  const row = await db
    .select()
    .from(customerAccounts)
    .where(and(eq(customerAccounts.tenantId, tenant.id), eq(customerAccounts.email, email)))
    .get();
  if (!row) return;
  // At most 5 reset emails an hour for one account.
  const recent = await db
    .select({ n: count() })
    .from(customerTokens)
    .where(
      and(
        eq(customerTokens.accountId, row.id),
        eq(customerTokens.purpose, 'reset'),
        gte(customerTokens.createdAt, Date.now() - RESET_LIFETIME),
      ),
    )
    .get();
  if ((recent?.n ?? 0) >= 5) return;
  await sendLink(db, env, tenant, row, 'reset');
};

/** Uses up a one-time link and returns its account, or explains why it does not work. */
const redeem = async (
  db: Database,
  tenantId: string,
  token: string,
  purpose: 'verify' | 'reset',
) => {
  const now = Date.now();
  const used = await db
    .update(customerTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(customerTokens.tokenHash, await sha256(token)),
        eq(customerTokens.tenantId, tenantId),
        eq(customerTokens.purpose, purpose),
        isNull(customerTokens.usedAt),
        gte(customerTokens.expiresAt, now),
      ),
    )
    .returning({ accountId: customerTokens.accountId })
    .get();
  if (!used) {
    throw new AppError(
      'VALIDATION_FAILED',
      purpose === 'verify'
        ? 'This link has expired or was already used.'
        : 'This reset link has expired or was already used. Ask for a new one.',
    );
  }
  return used.accountId;
};

export const resetPassword = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  token: string,
  password: string,
): Promise<CustomerSession> => {
  const accountId = await redeem(db, tenant.id, token, 'reset');
  const now = Date.now();
  // Opening the emailed link also proves the address belongs to them.
  const row = await db
    .update(customerAccounts)
    .set({
      passwordHash: await hashPassword(password),
      emailVerifiedAt: sql`coalesce(${customerAccounts.emailVerifiedAt}, ${now})`,
      lastLoginAt: now,
      updatedAt: now,
    })
    .where(eq(customerAccounts.id, accountId))
    .returning()
    .get();
  if (!row) throw new AppError('VALIDATION_FAILED', 'This reset link no longer works.');
  return session(env, row);
};

export const verifyEmail = async (db: Database, tenant: TenantContext, token: string) => {
  const accountId = await redeem(db, tenant.id, token, 'verify');
  const row = await db
    .update(customerAccounts)
    .set({ emailVerifiedAt: Date.now() })
    .where(eq(customerAccounts.id, accountId))
    .returning()
    .get();
  if (!row) throw new AppError('VALIDATION_FAILED', 'This link no longer works.');
  return toCustomer(row);
};

export const resendVerification = async (
  db: Database,
  env: Env,
  tenant: TenantContext,
  accountId: string,
) => {
  const row = await findAccount(db, tenant.id, accountId);
  if (!row || row.emailVerifiedAt !== null) return;
  await sendLink(db, env, tenant, row, 'verify');
};

export const updateCustomer = async (
  db: Database,
  tenant: TenantContext,
  accountId: string,
  input: { name: string; phone: string },
) => {
  const row = await findAccount(db, tenant.id, accountId);
  if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  const clientId = await upsertClient(db, tenant.id, {
    name: input.name,
    email: row.email,
    phone: input.phone,
    marketingConsent: false,
  });
  const updated = await db
    .update(customerAccounts)
    .set({ name: input.name, phone: input.phone, clientId, updatedAt: Date.now() })
    .where(eq(customerAccounts.id, accountId))
    .returning()
    .get();
  return toCustomer(updated ?? row);
};

export const toAccount = (row: AccountRow) => toCustomer(row);

/**
 * The client records whose visits belong to this account: its own, and once the email is
 * confirmed, any made with the same email (e.g. bookings from before the account existed).
 */
export const clientIdsFor = async (db: Database, row: AccountRow): Promise<string[]> => {
  const ids = new Set<string>(row.clientId ? [row.clientId] : []);
  if (row.emailVerifiedAt !== null) {
    const same = await db
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.tenantId, row.tenantId), eq(clients.email, row.email)))
      .all();
    for (const c of same) ids.add(c.id);
  }
  return [...ids];
};

/** Counts and the list of accounts for the business. */
export const accountsOverview = async (
  db: Database,
  tenantId: string,
  nowMs = Date.now(),
): Promise<CustomerAccountsOverview> => {
  const rows = await db
    .select()
    .from(customerAccounts)
    .where(eq(customerAccounts.tenantId, tenantId))
    .orderBy(sql`${customerAccounts.createdAt} desc`)
    .limit(500)
    .all();
  const clientIds = rows.map((r) => r.clientId).filter((id): id is string => Boolean(id));
  const visits = clientIds.length
    ? await db
        .select({
          clientId: appointments.clientId,
          n: count(),
          last: max(appointments.startsAt),
          lastBooked: max(appointments.createdAt),
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.tenantId, tenantId),
            inArray(appointments.clientId, clientIds),
            or(
              eq(appointments.status, 'confirmed'),
              eq(appointments.status, 'checked_in'),
              eq(appointments.status, 'completed'),
              eq(appointments.status, 'pending_payment'),
            ),
          ),
        )
        .groupBy(appointments.clientId)
        .all()
    : [];
  const byClient = new Map(visits.map((v) => [v.clientId, v]));
  const since = nowMs - 30 * DAY;
  const d = new Date(nowMs);
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);

  const accounts = rows.map((row) => {
    const v = row.clientId ? byClient.get(row.clientId) : undefined;
    return {
      ...toCustomer(row),
      lastLoginAt: row.lastLoginAt ? new Date(row.lastLoginAt).toISOString() : null,
      bookings: v?.n ?? 0,
      lastBookingAt: v?.last ? new Date(v.last).toISOString() : null,
      active: (row.lastLoginAt ?? 0) >= since || (v?.lastBooked ?? 0) >= since,
    };
  });
  return {
    total: rows.length,
    verified: rows.filter((r) => r.emailVerifiedAt !== null).length,
    active: accounts.filter((a) => a.active).length,
    newThisMonth: rows.filter((r) => r.createdAt >= monthStart).length,
    accounts: accounts.map(({ active: _active, ...rest }) => rest),
  };
};
