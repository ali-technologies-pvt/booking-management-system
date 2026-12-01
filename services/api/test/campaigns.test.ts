import { env, exports } from 'cloudflare:workers';
import { describe, expect, it, vi } from 'vitest';
import type { Campaign, CampaignAudienceCounts, NotificationJob } from '@platform/contracts';
import { signBookingLink } from '@platform/secrets';
import { newId } from '../src/lib/ids';
import { call, signUp } from './helpers';

const addClient = async (tenantId: string, email: string, consent: boolean) => {
  const id = newId();
  await env.DB.prepare(
    'INSERT INTO clients (id, tenant_id, name, email, phone, marketing_consent) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(
      id,
      tenantId,
      'Sara Khan',
      email,
      `+92300${Math.floor(1e6 + Math.random() * 8e6)}`,
      consent ? 1 : 0,
    )
    .run();
  return id;
};

const draft = {
  subject: 'Winter glow offer',
  message: 'Book a HydraFacial this month and get 20% off.',
  audience: 'all',
  channels: ['email'],
};

describe('campaigns', () => {
  it('counts who agreed, sends only to them, and limits campaigns per day', async () => {
    const queued: NotificationJob[] = [];
    vi.spyOn(env.NOTIFICATIONS, 'send').mockImplementation(((job: NotificationJob) => {
      queued.push(job);
      return Promise.resolve();
    }) as never);
    const { token, session } = await signUp();
    const tenantId = session.tenant.id;
    await addClient(tenantId, 'sara@example.com', true);
    await addClient(tenantId, '', true);
    await addClient(tenantId, 'no@example.com', false);

    const counts = await call<CampaignAudienceCounts>('/v1/campaigns/audience', { token });
    expect(counts.data).toMatchObject({
      all: { email: 1, sms: 2 },
      notAgreed: 1,
      smsReady: false,
      remainingToday: 3,
    });

    const sms = await call('/v1/campaigns', { token, body: { ...draft, channels: ['sms'] } });
    expect(sms.status).toBe(400);
    const lapsed = await call('/v1/campaigns', { token, body: { ...draft, audience: 'lapsed' } });
    expect(lapsed.status).toBe(400);

    const sent = await call<Campaign>('/v1/campaigns', { token, body: draft });
    expect(sent.status).toBe(201);
    expect(sent.data).toMatchObject({ status: 'sending', audienceSize: 1, channels: ['email'] });
    expect(queued.at(-1)).toEqual({
      type: 'campaign.send',
      tenantId,
      campaignId: sent.data.id,
      cursor: null,
    });

    await call('/v1/campaigns', { token, body: draft });
    await call('/v1/campaigns', { token, body: draft });
    const fourth = await call('/v1/campaigns', { token, body: draft });
    expect(fourth.status).toBe(429);
    const list = await call<Campaign[]>('/v1/campaigns', { token });
    expect(list.data).toHaveLength(3);
    vi.restoreAllMocks();
  });

  it('lets a client stop offers from the link in the email', async () => {
    const { session } = await signUp();
    const tenantId = session.tenant.id;
    const clientId = await addClient(tenantId, 'stop@example.com', true);
    const key = await signBookingLink(`unsubscribe:${clientId}`, env.ENCRYPTION_KEY);
    const url = `https://api.localhost/v1/unsubscribe?tenant=${tenantId}&client=${clientId}&key=${key}`;

    const page = await exports.default.fetch(url);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Yes, stop offers');

    const wrong = await exports.default.fetch(url.replace(key, 'x'.repeat(43)), { method: 'POST' });
    expect(wrong.status).toBe(400);

    const done = await exports.default.fetch(url, { method: 'POST' });
    expect(done.status).toBe(200);
    const row = await env.DB.prepare('SELECT marketing_consent AS c FROM clients WHERE id = ?')
      .bind(clientId)
      .first<{ c: number }>();
    expect(row?.c).toBe(0);
  });
});
