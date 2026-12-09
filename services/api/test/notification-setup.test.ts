import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import type { NotificationOverview, PlatformSession } from '@platform/contracts';
import { hashPassword } from '../src/lib/password';
import { newId } from '../src/lib/ids';
import { call, signUp } from './helpers';

const ADMIN = { email: 'messaging@platform.test', password: 'messaging admin password' };
let admin = '';

beforeAll(async () => {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO platform_admins (id, email, name, password_hash) VALUES (?, ?, ?, ?)',
  )
    .bind(newId(), ADMIN.email, 'Messaging Admin', await hashPassword(ADMIN.password))
    .run();
  admin = (await call<PlatformSession>('/v1/platform/auth/login', { body: ADMIN })).data
    .accessToken;
});

const request = {
  contactName: 'Ayesha Khan',
  contactPhone: '+923001234567',
  whatsappNumber: '+923001112233',
  displayName: 'Glow Aesthetics',
  languages: ['en', 'roman_ur'],
  wantsSms: true,
};

describe('we set up messaging for the business', () => {
  it('takes a request, lets the platform team save credentials, and goes live', async () => {
    const { token, session } = await signUp();
    const tenantId = session.tenant.id;

    const before = await call<NotificationOverview>('/v1/settings/notification-setup', { token });
    expect(before.data).toMatchObject({ setup: null, emailOn: true });
    expect(before.data.whatsapp.connected).toBe(false);

    const asked = await call<NotificationOverview>('/v1/settings/notification-setup/request', {
      token,
      body: request,
    });
    expect(asked.status).toBe(201);
    expect(asked.data.setup?.status).toBe('requested');

    const queue = await call<{ tenantId: string }[]>('/v1/platform/notification-setups', {
      token: admin,
    });
    expect(queue.data.map((q) => q.tenantId)).toContain(tenantId);

    // A WhatsApp number pasted into the Phone Number ID field is refused with a clear message.
    const wrong = await call(`/v1/platform/tenants/${tenantId}/notifications/whatsapp`, {
      token: admin,
      method: 'PUT',
      body: {
        phoneNumberId: '+923001112233',
        businessAccountId: '102345678901234',
        accessToken: `EAA${'x'.repeat(40)}`,
      },
    });
    expect(wrong.status).toBe(400);
    expect(JSON.stringify(wrong.error)).toContain('looks like a phone number');

    const saved = await call<NotificationOverview>(
      `/v1/platform/tenants/${tenantId}/notifications/whatsapp`,
      {
        token: admin,
        method: 'PUT',
        body: {
          phoneNumberId: '109876543210987',
          businessAccountId: '102345678901234',
          accessToken: `EAA${'x'.repeat(40)}`,
        },
      },
    );
    expect(saved.status).toBe(200);
    expect(saved.data.whatsapp.connected).toBe(true);
    expect(saved.data.setup?.status).toBe('in_progress');
    expect(JSON.stringify(saved.data)).not.toContain('x'.repeat(40));

    const live = await call<NotificationOverview>(
      `/v1/platform/tenants/${tenantId}/notifications/status`,
      { token: admin, method: 'PUT', body: { status: 'live', adminNote: 'All set' } },
    );
    expect(live.data.setup).toMatchObject({ status: 'live', adminNote: 'All set' });

    const seen = await call<NotificationOverview>('/v1/settings/notification-setup', { token });
    expect(seen.data.setup?.status).toBe('live');
    expect(seen.data.whatsapp.connected).toBe(true);
  });

  it('needs the platform team for the admin side and an owner for the request', async () => {
    const { token, session } = await signUp();
    expect(
      (await call(`/v1/platform/tenants/${session.tenant.id}/notifications`, { token })).status,
    ).toBe(401);
    expect((await call('/v1/settings/notification-setup')).status).toBe(401);
  });
});
