import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type {
  PlatformEmailStatus,
  PlatformSession,
  PlatformStats,
  TenantDetail,
  TenantSummary,
} from '@platform/contracts';
import { hashPassword } from '../src/lib/password';
import { newId } from '../src/lib/ids';
import { call, setUpClinic, signUp } from './helpers';

const ADMIN = { email: 'owner@platform.test', password: 'platform owner password' };

const platformToken = async () => {
  const login = await call<PlatformSession>('/v1/platform/auth/login', { body: ADMIN });
  expect(login.status).toBe(200);
  return login.data.accessToken;
};

beforeAll(async () => {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO platform_admins (id, email, name, password_hash) VALUES (?, ?, ?, ?)',
  )
    .bind(newId(), ADMIN.email, 'Platform Owner', await hashPassword(ADMIN.password))
    .run();
});

describe('Super Admin Portal', () => {
  it('signs a platform admin in and refuses a wrong password', async () => {
    expect(
      (await call('/v1/platform/auth/login', { body: { ...ADMIN, password: 'nope' } })).status,
    ).toBe(401);
    expect(await platformToken()).toBeTruthy();
  });

  it('shows whether client email is set up, and explains a test send without a key', async () => {
    const token = await platformToken();
    const status = await call<PlatformEmailStatus>('/v1/platform/email', { token });
    expect(status.status).toBe(200);
    expect(status.data.configured).toBe(false);
    const test = await call('/v1/platform/email/test', { token, body: { to: 'me@example.com' } });
    expect(test.status).toBe(400);
    expect((await call('/v1/platform/email', {})).status).toBe(401);
  });

  it('keeps business and platform tokens apart', async () => {
    const { token: staffToken } = await signUp();
    expect((await call('/v1/platform/stats', { token: staffToken })).status).toBe(401);
    expect((await call('/v1/platform/stats')).status).toBe(401);

    const adminToken = await platformToken();
    expect((await call('/v1/services', { token: adminToken })).status).toBe(401);
  });

  it('lists businesses with their owner and numbers, and filters them', async () => {
    const { slug } = await setUpClinic();
    const token = await platformToken();

    const all = await call<TenantSummary[]>('/v1/platform/tenants', { token });
    const mine = all.data.find((t) => t.slug === slug);
    expect(mine).toMatchObject({
      status: 'active',
      country: 'PK',
      staffCount: 1,
      timezone: 'Asia/Karachi',
    });
    expect(mine?.owner?.email).toBe(`${slug}@example.com`);

    const searched = await call<TenantSummary[]>(`/v1/platform/tenants?search=${slug}`, { token });
    expect(searched.data.map((t) => t.slug)).toEqual([slug]);

    const stats = await call<PlatformStats>('/v1/platform/stats', { token });
    expect(stats.data.tenants.total).toBeGreaterThanOrEqual(1);
    expect(stats.data.tenantsByCountry.PK).toBeGreaterThanOrEqual(1);
  });

  it('suspends a business, which locks out its staff and its Client Portal, then reactivates it', async () => {
    const { slug, session } = await setUpClinic();
    const token = await platformToken();

    const noReason = await call(`/v1/platform/tenants/${session.tenant.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'suspended' },
    });
    expect(noReason.status).toBe(400);

    const suspended = await call<TenantDetail>(`/v1/platform/tenants/${session.tenant.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'suspended', reason: 'Unpaid subscription' },
    });
    expect(suspended.status).toBe(200);
    expect(suspended.data.status).toBe('suspended');
    expect(suspended.data.history[0]).toMatchObject({
      action: 'platform.tenant_suspended',
      note: 'Unpaid subscription',
      by: 'Platform Owner',
    });

    expect((await call('/v1/services', { token: session.accessToken })).status).toBe(403);
    expect((await call('/v1/public/tenant', { tenant: slug })).status).toBe(404);

    const back = await call<TenantDetail>(`/v1/platform/tenants/${session.tenant.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'active' },
    });
    expect(back.data.status).toBe('active');
    expect((await call('/v1/services', { token: session.accessToken })).status).toBe(200);
  });
});
