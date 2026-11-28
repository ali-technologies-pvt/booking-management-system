import { describe, expect, it } from 'vitest';
import { call, signUp } from './helpers';

describe('sign-up and sign-in', () => {
  it('creates a business and signs the owner in', async () => {
    const { session } = await signUp();
    expect(session.user.role).toBe('owner');
    expect(session.accessToken).toBeTruthy();

    const me = await call<{ user: { name: string } }>('/v1/auth/me', {
      token: session.accessToken,
    });
    expect(me.status).toBe(200);
    expect(me.data.user.name).toBe('Ayesha Khan');
  });

  it('refuses a web address that is already taken', async () => {
    const { slug } = await signUp();
    const again = await call('/v1/signup', {
      body: {
        businessName: 'Copy',
        slug,
        country: 'GB',
        timezone: 'Europe/London',
        ownerName: 'Someone',
        email: 'other@example.com',
        password: 'another long password',
      },
    });
    expect(again.status).toBe(409);
    expect(again.error?.code).toBe('SLUG_TAKEN');
  });

  it('explains every invalid field', async () => {
    const result = await call<unknown>('/v1/signup', {
      body: { businessName: 'X', slug: 'A B', country: 'FR' },
    });
    expect(result.status).toBe(400);
    expect(result.error?.code).toBe('VALIDATION_FAILED');
  });

  it('signs in with the right password only', async () => {
    const { slug } = await signUp({ email: 'login-test@example.com' });
    const ok = await call('/v1/auth/login', {
      body: {
        email: 'login-test@example.com',
        password: 'correct horse battery',
        tenantSlug: slug,
      },
    });
    expect(ok.status).toBe(200);

    const wrong = await call('/v1/auth/login', {
      body: { email: 'login-test@example.com', password: 'wrong password', tenantSlug: slug },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.error?.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects requests without a valid token', async () => {
    expect((await call('/v1/services')).status).toBe(401);
    expect((await call('/v1/services', { token: 'not-a-token' })).status).toBe(401);
  });

  it('shows the public profile with default branding and currency', async () => {
    const { slug } = await signUp();
    const tenant = await call<{
      currency: string;
      timezone: string;
      branding: { primaryColor: string };
    }>('/v1/public/tenant', { tenant: slug });
    expect(tenant.status).toBe(200);
    expect(tenant.data.currency).toBe('PKR');
    expect(tenant.data.timezone).toBe('Asia/Karachi');
    expect(tenant.data.branding.primaryColor).toMatch(/^#/);
  });

  it('returns 404 for an unknown business', async () => {
    const result = await call('/v1/public/tenant', { tenant: 'does-not-exist' });
    expect(result.status).toBe(404);
    expect(result.error?.code).toBe('TENANT_NOT_FOUND');
  });
});

describe('tenant isolation', () => {
  it('never shows one business the services of another', async () => {
    const a = await signUp();
    const b = await signUp();
    await call('/v1/services', {
      token: a.token,
      body: { name: 'Secret facial', durationMin: 30, priceMinor: 100 },
    });

    const bServices = await call<unknown[]>('/v1/services', { token: b.token });
    expect(bServices.data).toEqual([]);

    const bPublic = await call<unknown[]>('/v1/public/services', { tenant: b.slug });
    expect(bPublic.data).toEqual([]);
  });

  it('refuses to link another business’s staff to a service', async () => {
    const a = await signUp();
    const b = await signUp();
    const staffA = await call<{ id: string }>('/v1/staff', {
      token: a.token,
      body: { displayName: 'Dr. A' },
    });
    const result = await call('/v1/services', {
      token: b.token,
      body: { name: 'Facial', durationMin: 30, priceMinor: 100, staffIds: [staffA.data.id] },
    });
    expect(result.status).toBe(400);
  });
});
