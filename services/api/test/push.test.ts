import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { call, setUpClinic } from './helpers';

const subscription = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
});

const count = async (endpoint: string) =>
  (
    await env.DB.prepare(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = ?`)
      .bind(endpoint)
      .first<{ n: number }>()
  )?.n;

describe('push subscriptions', () => {
  it('lets a signed-in user turn notifications on and off for one device', async () => {
    const clinic = await setUpClinic();
    const endpoint = 'https://push.example.com/send/abc';
    const on = await call('/v1/push/subscribe', {
      token: clinic.token,
      body: subscription(endpoint),
    });
    expect(on.status).toBe(204);
    // Subscribing again from the same browser keeps one row.
    await call('/v1/push/subscribe', { token: clinic.token, body: subscription(endpoint) });
    expect(await count(endpoint)).toBe(1);

    const off = await call('/v1/push/unsubscribe', { token: clinic.token, body: { endpoint } });
    expect(off.status).toBe(204);
    expect(await count(endpoint)).toBe(0);
  });

  it('needs a sign-in, rejects plain http, and cannot remove another business’s device', async () => {
    const a = await setUpClinic();
    const b = await setUpClinic();
    const endpoint = 'https://push.example.com/send/xyz';
    expect((await call('/v1/push/subscribe', { body: subscription(endpoint) })).status).toBe(401);
    expect(
      (
        await call('/v1/push/subscribe', {
          token: a.token,
          body: subscription('http://push.example.com/insecure'),
        })
      ).status,
    ).toBe(400);

    await call('/v1/push/subscribe', { token: a.token, body: subscription(endpoint) });
    await call('/v1/push/unsubscribe', { token: b.token, body: { endpoint } });
    expect(await count(endpoint)).toBe(1);
  });

  it('tells the browser whether notifications are set up', async () => {
    const clinic = await setUpClinic();
    const config = await call<{ publicKey: string | null }>('/v1/push/config', {
      token: clinic.token,
    });
    expect(config.status).toBe(200);
    expect(config.data).toHaveProperty('publicKey');
  });
});
