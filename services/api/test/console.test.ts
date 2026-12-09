import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type {
  BillingOverview,
  MyPlan,
  Plan,
  PlatformSession,
  PlatformSettings,
  Session,
  Subscription,
  TenantDetail,
  TenantUser,
  Ticket,
  TicketSummary,
  AuditEntry,
} from '@platform/contracts';
import { hashPassword } from '../src/lib/password';
import { newId } from '../src/lib/ids';
import { call, signUp, TZ } from './helpers';

const ADMIN = { email: 'console@platform.test', password: 'console owner password' };
const STARTER = '0000000000000000000000STRT';
const GROWTH = '0000000000000000000000GRWT';
let token = '';

beforeAll(async () => {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO platform_admins (id, email, name, password_hash) VALUES (?, ?, ?, ?)',
  )
    .bind(newId(), ADMIN.email, 'Console Owner', await hashPassword(ADMIN.password))
    .run();
  const login = await call<PlatformSession>('/v1/platform/auth/login', { body: ADMIN });
  token = login.data.accessToken;
});

let counter = 0;
const slug = () => `made-${Date.now().toString(36)}${(counter += 1)}`;

const createBusiness = async (planId: string | null = null, trialDays = 14) => {
  const s = slug();
  const res = await call<{ tenant: TenantDetail; temporaryPassword: string | null }>(
    '/v1/platform/tenants',
    {
      token,
      body: {
        businessName: 'Made By Admin',
        slug: s,
        country: 'GB',
        timezone: 'Europe/London',
        ownerName: 'Olivia Owner',
        ownerEmail: `${s}@example.com`,
        planId,
        trialDays,
      },
    },
  );
  expect(res.status).toBe(201);
  return { ...res.data, slug: s, email: `${s}@example.com` };
};

const ownerLogin = (tenantSlug: string, email: string, password: string) =>
  call<Session>('/v1/auth/login', { body: { tenantSlug, email, password } });

describe('Super Admin control panel', () => {
  it('ships three plans and refuses business tokens', async () => {
    const plans = await call<Plan[]>('/v1/platform/plans', { token });
    expect(plans.data.map((p) => p.code)).toEqual(['starter', 'growth', 'pro']);
    const { token: staffToken } = await signUp();
    expect((await call('/v1/platform/plans', { token: staffToken })).status).toBe(401);
    expect((await call('/v1/platform/plans')).status).toBe(401);
  });

  it('creates a business with a one-time password the owner can sign in with', async () => {
    const made = await createBusiness(STARTER, 7);
    expect(made.tenant.plan).toMatchObject({ name: 'Starter', status: 'trialing' });
    expect(made.temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/);
    const login = await ownerLogin(made.slug, made.email, made.temporaryPassword ?? '');
    expect(login.status).toBe(200);
    expect(login.data.user.role).toBe('owner');
  });

  it('enforces plan limits and features', async () => {
    const made = await createBusiness(STARTER);
    const login = await ownerLogin(made.slug, made.email, made.temporaryPassword ?? '');
    const owner = login.data.accessToken;

    for (let i = 0; i < 3; i += 1) {
      expect(
        (await call('/v1/staff', { token: owner, body: { displayName: `S${i}` } })).status,
      ).toBe(201);
    }
    const fourth = await call('/v1/staff', { token: owner, body: { displayName: 'Too many' } });
    expect(fourth.status).toBe(402);
    expect(fourth.error?.code).toBe('PLAN_LIMIT');

    const promo = await call('/v1/promotions', {
      token: owner,
      body: { code: 'WELCOME', kind: 'percent', value: 10 },
    });
    expect(promo.status).toBe(402);

    const plan = await call<MyPlan>('/v1/account/plan', { token: owner });
    expect(plan.data).toMatchObject({
      limits: { maxStaff: 3, maxBookingsPerMonth: 300 },
      usage: { staff: 3 },
      impersonated: false,
    });
    expect(plan.data.features.promoCodes).toBe(false);

    // Upgrading lifts the limit straight away.
    await call(`/v1/platform/tenants/${made.tenant.id}/subscription`, {
      token,
      method: 'PUT',
      body: { planId: GROWTH, status: 'active', trialEndsAt: null, paidUntil: null, note: null },
    });
    expect(
      (await call('/v1/staff', { token: owner, body: { displayName: 'Now fine' } })).status,
    ).toBe(201);
  });

  it('records a payment, moves the paid period and shows up in billing', async () => {
    const made = await createBusiness(GROWTH);
    const paid = await call<Subscription>(`/v1/platform/tenants/${made.tenant.id}/payments`, {
      token,
      body: {
        amountMinor: 6500,
        method: 'bank_transfer',
        reference: 'INV-1',
        months: 3,
        paidAt: new Date().toISOString(),
      },
    });
    expect(paid.status).toBe(201);
    expect(paid.data.status).toBe('active');
    expect(paid.data.currency).toBe('GBP');
    const days = (Date.parse(paid.data.paidUntil ?? '') - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(88);
    expect(days).toBeLessThan(93);

    const billing = await call<BillingOverview>('/v1/platform/billing', { token });
    expect(billing.data.mrr.GBP).toBeGreaterThanOrEqual(6500);
    expect(billing.data.recent.some((p) => p.tenantId === made.tenant.id)).toBe(true);
    expect(billing.data.monthly).toHaveLength(6);
  });

  it('manages the team: add, change role, keep one owner, reset password, remove', async () => {
    const made = await createBusiness();
    const base = `/v1/platform/tenants/${made.tenant.id}/users`;
    const added = await call<{ temporaryPassword: string }>(base, {
      token,
      body: {
        name: 'Rita Reception',
        email: `rita-${made.slug}@example.com`,
        role: 'receptionist',
      },
    });
    expect(added.status).toBe(201);

    const list = await call<TenantUser[]>(base, { token });
    const owner = list.data.find((u) => u.role === 'owner');
    const rita = list.data.find((u) => u.role === 'receptionist');
    expect(owner && rita).toBeTruthy();

    const demote = await call(`${base}/${owner?.id}`, {
      token,
      method: 'PATCH',
      body: { role: 'manager' },
    });
    expect(demote.status).toBe(400);

    const promoted = await call<TenantUser[]>(`${base}/${rita?.id}`, {
      token,
      method: 'PATCH',
      body: { role: 'manager' },
    });
    expect(promoted.data.find((u) => u.id === rita?.id)?.role).toBe('manager');

    const reset = await call<{ temporaryPassword: string }>(`${base}/${owner?.id}/reset-password`, {
      token,
      body: {},
    });
    expect((await ownerLogin(made.slug, made.email, made.temporaryPassword ?? '')).status).toBe(
      401,
    );
    expect((await ownerLogin(made.slug, made.email, reset.data.temporaryPassword)).status).toBe(
      200,
    );

    expect((await call(`${base}/${rita?.id}`, { token, method: 'DELETE' })).status).toBe(204);
  });

  it('signs in as a business for an hour, and says so', async () => {
    const made = await createBusiness();
    const noReason = await call(`/v1/platform/tenants/${made.tenant.id}/impersonate`, {
      token,
      body: { reason: '' },
    });
    expect(noReason.status).toBe(400);

    const res = await call<Session>(`/v1/platform/tenants/${made.tenant.id}/impersonate`, {
      token,
      body: { reason: 'Owner asked for help with services' },
    });
    expect(res.status).toBe(200);
    const minutes = (Date.parse(res.data.expiresAt) - Date.now()) / 60_000;
    expect(minutes).toBeLessThanOrEqual(60);
    const plan = await call<MyPlan>('/v1/account/plan', { token: res.data.accessToken });
    expect(plan.data.impersonated).toBe(true);
    expect((await call('/v1/services', { token: res.data.accessToken })).status).toBe(200);

    const trail = await call<AuditEntry[]>(`/v1/platform/audit?tenantId=${made.tenant.id}`, {
      token,
    });
    expect(trail.data.map((e) => e.action)).toContain('platform.impersonated');
  });

  it('closes public sign-up from settings', async () => {
    const before = await call<PlatformSettings>('/v1/platform/settings', { token });
    await call('/v1/platform/settings', {
      token,
      method: 'PUT',
      body: { ...before.data, signupOpen: false, announcement: 'Maintenance tonight' },
    });
    const refused = await call('/v1/signup', {
      body: {
        businessName: 'Closed',
        slug: slug(),
        country: 'PK',
        timezone: TZ,
        ownerName: 'Nobody',
        email: `closed-${slug()}@example.com`,
        password: 'correct horse battery',
      },
    });
    expect(refused.status).toBe(403);
    expect(refused.error?.code).toBe('SIGNUP_CLOSED');
    await call('/v1/platform/settings', { token, method: 'PUT', body: before.data });

    const { token: fresh } = await signUp();
    const plan = await call<MyPlan>('/v1/account/plan', { token: fresh });
    expect(plan.data.subscription).toMatchObject({ planName: 'Growth', status: 'trialing' });
  });

  it('runs a support conversation both ways', async () => {
    const { token: owner, session } = await signUp();
    const opened = await call<Ticket>('/v1/support/tickets', {
      token: owner,
      body: { subject: 'WhatsApp not sending', body: 'Messages are stuck since morning.' },
    });
    expect(opened.status).toBe(201);

    const inbox = await call<TicketSummary[]>('/v1/platform/support?status=open', { token });
    expect(
      inbox.data.some((t) => t.id === opened.data.id && t.tenantId === session.tenant.id),
    ).toBe(true);

    const replied = await call<Ticket>(`/v1/platform/support/${opened.data.id}/reply`, {
      token,
      body: { body: 'Fixed. Please try again.' },
    });
    expect(replied.data.status).toBe('waiting');
    expect(replied.data.messages.map((m) => m.author)).toEqual(['business', 'platform']);

    const mine = await call<Ticket>(`/v1/support/tickets/${opened.data.id}`, { token: owner });
    expect(mine.data.messages).toHaveLength(2);

    // Another business cannot read it.
    const { token: other } = await signUp();
    expect((await call(`/v1/support/tickets/${opened.data.id}`, { token: other })).status).toBe(
      404,
    );
  });

  it('deletes a business only when its address is typed', async () => {
    const made = await createBusiness();
    const wrong = await call(`/v1/platform/tenants/${made.tenant.id}?confirm=nope`, {
      token,
      method: 'DELETE',
    });
    expect(wrong.status).toBe(400);
    const ok = await call(`/v1/platform/tenants/${made.tenant.id}?confirm=${made.slug}`, {
      token,
      method: 'DELETE',
    });
    expect(ok.status).toBe(204);
    expect((await call(`/v1/platform/tenants/${made.tenant.id}`, { token })).status).toBe(404);
    expect((await ownerLogin(made.slug, made.email, made.temporaryPassword ?? '')).status).toBe(
      401,
    );
  });
});
