import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { createDb } from '@platform/db';
import { CAMPAIGN_BATCH, sendCampaignBatch } from '../src/campaigns';

let n = 0;
const NOW = Date.UTC(2026, 11, 1, 6, 0);

const seedBusiness = async (clientCount: number, audience = 'all') => {
  n += 1;
  const t = `CT${n}`;
  const stmts = [
    env.DB.prepare(
      `INSERT INTO tenants (id, slug, name, country, currency, branding, settings, profile) VALUES (?, ?, 'Glow', 'PK', 'PKR', '{}', '{}', '{"email":"desk@glow.example"}')`,
    ).bind(t, `cglow-${n}`),
    env.DB.prepare(
      `INSERT INTO branches (id, tenant_id, name, timezone, is_default) VALUES (?, ?, 'Main', 'Asia/Karachi', 1)`,
    ).bind(`${t}B`, t),
    env.DB.prepare(
      `INSERT INTO staff (id, tenant_id, branch_id, display_name) VALUES (?, ?, ?, 'Dr. Sara')`,
    ).bind(`${t}S`, t, `${t}B`),
    env.DB.prepare(
      `INSERT INTO services (id, tenant_id, name, duration_min, price_minor, currency) VALUES (?, ?, 'HydraFacial', 60, 100, 'PKR')`,
    ).bind(`${t}V`, t),
    env.DB.prepare(
      `INSERT INTO promotions (id, tenant_id, code, discount_type, value) VALUES (?, ?, 'WINTER20', 'percent', 20)`,
    ).bind(`${t}P`, t),
    // Never agreed: must not be messaged.
    env.DB.prepare(
      `INSERT INTO clients (id, tenant_id, name, email, phone, marketing_consent) VALUES (?, ?, 'No Thanks', 'no@example.com', '+923000000000', 0)`,
    ).bind(`${t}C-none`, t),
    env.DB.prepare(
      `INSERT INTO campaigns (id, tenant_id, subject, message, promotion_id, audience, channels, audience_size, created_at) VALUES (?, ?, 'Winter glow', 'Twenty percent off all facials.', ?, ?, '["email"]', ?, ?)`,
    ).bind(`${t}K`, t, `${t}P`, audience, clientCount, NOW),
  ];
  for (let i = 0; i < clientCount; i += 1) {
    const id = `${t}C${String(i).padStart(3, '0')}`;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO clients (id, tenant_id, name, email, phone, marketing_consent) VALUES (?, ?, ?, ?, ?, 1)`,
      ).bind(id, t, `Client ${i}`, `c${i}@example.com`, `+92301${String(1000000 + i)}`),
    );
  }
  await env.DB.batch(stmts);
  return { tenantId: t, campaignId: `${t}K` };
};

const fakeResend = () => {
  const calls: { url: string; body: unknown[] }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    calls.push({ url: String(input), body });
    return new Response(JSON.stringify({ data: body.map((_, i) => ({ id: `em_${i}` })) }));
  }) as typeof fetch;
  return { fetcher, calls };
};

const deps = (fetcher: typeof fetch) => ({
  db: createDb(env.DB),
  encryptionKey: env.ENCRYPTION_KEY,
  email: { apiKey: 're_test', from: 'Bookings <b@example.com>' },
  clientPortalUrl: 'https://booking.example.com/b',
  apiPublicUrl: 'https://booking.example.com/api',
  fetcher,
});

describe('campaigns', () => {
  it('emails everyone who agreed, once, with the code and a way to stop', async () => {
    const ids = await seedBusiness(2);
    const net = fakeResend();
    const job = { type: 'campaign.send' as const, ...ids, cursor: null };

    expect(await sendCampaignBatch(job, deps(net.fetcher))).toBeNull();
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]?.url).toBe('https://api.resend.com/emails/batch');
    const emails = net.calls[0]?.body as {
      to: string[];
      from: string;
      reply_to: string[];
      html: string;
      headers: Record<string, string>;
    }[];
    expect(emails.map((e) => e.to[0])).toEqual(['c0@example.com', 'c1@example.com']);
    expect(emails[0]?.from).toBe('"Glow" <b@example.com>');
    expect(emails[0]?.reply_to).toEqual(['desk@glow.example']);
    expect(emails[0]?.html).toContain('WINTER20');
    expect(emails[0]?.html).toContain('https://booking.example.com/b/cglow-');
    expect(emails[0]?.headers['List-Unsubscribe']).toContain(
      'https://booking.example.com/api/v1/unsubscribe?tenant=',
    );

    const row = await env.DB.prepare(
      'SELECT status, sent_count AS sent FROM campaigns WHERE id = ?',
    )
      .bind(ids.campaignId)
      .first<{ status: string; sent: number }>();
    expect(row).toEqual({ status: 'sent', sent: 2 });

    // Running the same job again sends nothing more.
    expect(await sendCampaignBatch(job, deps(net.fetcher))).toBeNull();
    expect(net.calls).toHaveLength(1);
  });

  it('works through big lists in batches', async () => {
    const ids = await seedBusiness(CAMPAIGN_BATCH + 3);
    const net = fakeResend();
    const next = await sendCampaignBatch(
      { type: 'campaign.send', ...ids, cursor: null },
      deps(net.fetcher),
    );
    expect(next?.cursor).toBeTruthy();
    expect(net.calls[0]?.body).toHaveLength(CAMPAIGN_BATCH);
    expect(next && (await sendCampaignBatch(next, deps(net.fetcher)))).toBeNull();
    expect(net.calls[1]?.body).toHaveLength(3);
  });

  it('reaches only recent clients when asked', async () => {
    const ids = await seedBusiness(2, 'recent');
    const t = ids.tenantId;
    await env.DB.prepare(
      `INSERT INTO appointments (id, tenant_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, blocked_start, blocked_end, status, source, price_minor, currency, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 'online', 100, 'PKR', 'pay_at_clinic')`,
    )
      .bind(`${t}A`, t, `${t}B`, `${t}C001`, `${t}S`, `${t}V`, NOW - 86_400_000, NOW, NOW, NOW)
      .run();
    const net = fakeResend();
    await sendCampaignBatch({ type: 'campaign.send', ...ids, cursor: null }, deps(net.fetcher));
    expect((net.calls[0]?.body as { to: string[] }[]).map((e) => e.to[0])).toEqual([
      'c1@example.com',
    ]);
  });
});
