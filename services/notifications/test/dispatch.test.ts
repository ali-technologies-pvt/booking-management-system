import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDb } from '@platform/db';
import { encryptJson, signBookingLink } from '@platform/secrets';
import { fromBase64Url, toBase64Url, type VapidKeys } from '../src/channels/webpush';
import { dispatch, RetryLater } from '../src/dispatch';
import { dueReminders, releaseUnpaidBookings, UNPAID_GRACE_MS } from '../src/reminders';

const START = Date.UTC(2026, 11, 1, 6, 0);
let n = 0;

/** Inserts one business with one confirmed booking and returns their ids. */
const seed = async (status = 'confirmed') => {
  n += 1;
  const t = `T${n}`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO tenants (id, slug, name, country, currency, branding, settings) VALUES (?, ?, 'Glow', 'PK', 'PKR', '{}', '{}')`,
    ).bind(t, `glow-${n}`),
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
      `INSERT INTO clients (id, tenant_id, name, email, phone) VALUES (?, ?, 'Fatima Ali', 'f@example.com', '+923001234567')`,
    ).bind(`${t}C`, t),
    env.DB.prepare(
      `INSERT INTO appointments (id, tenant_id, branch_id, client_id, staff_id, service_id, starts_at, ends_at, blocked_start, blocked_end, status, source, price_minor, currency, payment_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'online', 100, 'PKR', 'pay_at_clinic')`,
    ).bind(
      `${t}A`,
      t,
      `${t}B`,
      `${t}C`,
      `${t}S`,
      `${t}V`,
      START,
      START + 3_600_000,
      START,
      START + 3_600_000,
      status,
    ),
  ]);
  return { tenantId: t, appointmentId: `${t}A` };
};

const connect = async (tenantId: string, kind: 'whatsapp' | 'sms') => {
  const config =
    kind === 'sms'
      ? {
          provider: 'twilio',
          accountSid: `AC${'a'.repeat(32)}`,
          authToken: 'x'.repeat(24),
          from: '+15005550006',
        }
      : {
          phoneNumberId: '1234567',
          businessAccountId: '7654321',
          accessToken: 'y'.repeat(30),
          templateLanguage: 'en',
          templates: { confirmation: 'appt_ok', reminder: 'appt_soon', cancellation: 'appt_off' },
        };
  await env.DB.prepare(
    `INSERT INTO tenant_integrations (id, tenant_id, kind, config_encrypted, status) VALUES (?, ?, ?, ?, 'active')`,
  )
    .bind(`${tenantId}${kind}`, tenantId, kind, await encryptJson(config, env.ENCRYPTION_KEY))
    .run();
};

/** A fake network that records every request and answers with the given statuses in turn. */
const fakeFetch = (...statuses: number[]) => {
  const calls: { url: string; body: string }[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: String(init?.body ?? '') });
    const status = statuses[calls.length - 1] ?? 200;
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }], sid: 'SM1', id: 'em_1' }), {
      status,
    });
  }) as typeof fetch;
  return { fetcher, calls };
};

const deps = (fetcher: typeof fetch, withEmail = false) => ({
  db: createDb(env.DB),
  encryptionKey: env.ENCRYPTION_KEY,
  email: withEmail ? { apiKey: 're_test', from: 'Bookings <b@example.com>' } : null,
  fetcher,
});

const sentRows = async (appointmentId: string) =>
  (
    await env.DB.prepare(
      `SELECT channel, status, template FROM notifications WHERE appointment_id = ? ORDER BY created_at`,
    )
      .bind(appointmentId)
      .all<{ channel: string; status: string; template: string }>()
  ).results;

describe('dispatch', () => {
  beforeEach(() => {
    n += 100;
  });

  it('sends the confirmation through the clinic’s own WhatsApp template', async () => {
    const { tenantId, appointmentId } = await seed();
    await connect(tenantId, 'whatsapp');
    const net = fakeFetch(200);
    await dispatch({ type: 'appointment.confirmed', tenantId, appointmentId }, deps(net.fetcher));

    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]?.url).toContain('/1234567/messages');
    const body = JSON.parse(net.calls[0]?.body ?? '{}');
    expect(body.to).toBe('923001234567');
    expect(body.template.name).toBe('appt_ok');
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text)).toContain(
      'HydraFacial',
    );
    expect(await sentRows(appointmentId)).toEqual([
      { channel: 'whatsapp', status: 'sent', template: 'confirmation' },
    ]);
  });

  it('falls back to SMS when WhatsApp refuses the message', async () => {
    const { tenantId, appointmentId } = await seed();
    await connect(tenantId, 'whatsapp');
    await connect(tenantId, 'sms');
    const net = fakeFetch(400, 201);
    await dispatch({ type: 'appointment.confirmed', tenantId, appointmentId }, deps(net.fetcher));

    expect(net.calls.map((c) => new URL(c.url).hostname)).toEqual([
      'graph.facebook.com',
      'api.twilio.com',
    ]);
    expect((await sentRows(appointmentId)).map((r) => `${r.channel}:${r.status}`)).toEqual([
      'whatsapp:failed',
      'sms:sent',
    ]);
    const integration = await env.DB.prepare(
      `SELECT status FROM tenant_integrations WHERE tenant_id = ? AND kind = 'whatsapp'`,
    )
      .bind(tenantId)
      .first<{ status: string }>();
    expect(integration?.status).toBe('failed');
  });

  it('asks the queue to retry when the provider is temporarily down', async () => {
    const { tenantId, appointmentId } = await seed();
    await connect(tenantId, 'sms');
    const net = fakeFetch(503);
    await expect(
      dispatch({ type: 'appointment.confirmed', tenantId, appointmentId }, deps(net.fetcher)),
    ).rejects.toBeInstanceOf(RetryLater);
  });

  it('never sends the same message twice when a job is retried', async () => {
    const { tenantId, appointmentId } = await seed();
    await connect(tenantId, 'sms');
    const net = fakeFetch(201, 201);
    const job = { type: 'appointment.confirmed', tenantId, appointmentId } as const;
    await dispatch(job, deps(net.fetcher));
    await dispatch(job, deps(net.fetcher));
    expect(net.calls).toHaveLength(1);
  });

  it('skips reminders for cancelled bookings', async () => {
    const { tenantId, appointmentId } = await seed('cancelled');
    await connect(tenantId, 'sms');
    const net = fakeFetch();
    await dispatch(
      { type: 'appointment.reminder', reminder: '24h', tenantId, appointmentId },
      deps(net.fetcher),
    );
    expect(net.calls).toHaveLength(0);
  });

  it('also emails the client when email is configured', async () => {
    const { tenantId, appointmentId } = await seed();
    const net = fakeFetch(200);
    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      deps(net.fetcher, true),
    );
    expect(net.calls[0]?.url).toBe('https://api.resend.com/emails');
    const body = JSON.parse(net.calls[0]?.body ?? '{}');
    expect(body.subject).toBe("You're booked: HydraFacial, Tuesday 1 December at 11:00\u00a0am");
    expect(body.from).toBe('"Glow" <b@example.com>');
    expect(body.html).toContain('You’re booked');
    expect(body.html).toContain('Dr. Sara');
    expect(body.text).toContain('HydraFacial with Dr. Sara');
    expect(body.attachments[0].filename).toBe('booking.ics');
    expect(atob(body.attachments[0].content)).toContain('DTSTART:20261201T060000Z');
  });

  it('sends replies to the business and tells it about the online booking', async () => {
    const { tenantId, appointmentId } = await seed();
    await env.DB.prepare(`UPDATE tenants SET profile = ? WHERE id = ?`)
      .bind(
        JSON.stringify({ email: 'desk@glow.example', address: '1 Mall Road, Lahore' }),
        tenantId,
      )
      .run();
    const net = fakeFetch(200, 200);
    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      { ...deps(net.fetcher, true), businessPortalUrl: 'https://app.example.com' },
    );
    const [client, team] = net.calls.map((call) => JSON.parse(call.body));
    expect(client.reply_to).toEqual(['desk@glow.example']);
    expect(client.html).toContain('1 Mall Road, Lahore');
    expect(team.to).toEqual(['desk@glow.example']);
    expect(team.subject).toContain('New booking: Fatima Ali');
    expect(team.html).toContain('https://app.example.com/calendar');

    // Switched off in settings: only the client hears.
    const second = await seed();
    await env.DB.prepare(`UPDATE tenants SET profile = ?, settings = ? WHERE id = ?`)
      .bind(
        JSON.stringify({ email: 'desk@glow.example' }),
        JSON.stringify({
          minNoticeMin: 0,
          bookingWindowDays: 30,
          cancellationHours: 24,
          emailNewBookings: false,
        }),
        second.tenantId,
      )
      .run();
    const quiet = fakeFetch(200);
    await dispatch({ type: 'appointment.confirmed', ...second }, deps(quiet.fetcher, true));
    expect(quiet.calls).toHaveLength(1);
  });

  it('tells the client about each move, but only for the latest time', async () => {
    const { tenantId, appointmentId } = await seed();
    const net = fakeFetch(200, 200);
    const job = {
      type: 'appointment.rescheduled' as const,
      tenantId,
      appointmentId,
      startsAt: new Date(START).toISOString(),
    };
    await dispatch(job, deps(net.fetcher, true));
    await dispatch(job, deps(net.fetcher, true));
    expect(net.calls).toHaveLength(1);
    expect(JSON.parse(net.calls[0]?.body ?? '{}').subject).toContain('moved to');

    // A job for an older time is skipped once the booking has moved again.
    await dispatch(
      { ...job, startsAt: new Date(START - 3_600_000).toISOString() },
      deps(net.fetcher, true),
    );
    expect(net.calls).toHaveLength(1);
  });

  it('skips email for clients without an address', async () => {
    const { tenantId, appointmentId } = await seed();
    await env.DB.prepare(`UPDATE clients SET email = '' WHERE tenant_id = ?`).bind(tenantId).run();
    const net = fakeFetch(200);
    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      deps(net.fetcher, true),
    );
    expect(net.calls).toHaveLength(0);
  });

  it('puts the client’s private manage link in the message', async () => {
    const { tenantId, appointmentId } = await seed();
    const net = fakeFetch(200);
    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      { ...deps(net.fetcher, true), clientPortalUrl: 'https://yourdomain.com' },
    );
    const text = JSON.parse(net.calls[0]?.body ?? '{}').text as string;
    const key = await signBookingLink(appointmentId, env.ENCRYPTION_KEY);
    expect(text).toContain(`/bookings/${appointmentId}/${key}`);
    expect(text).toMatch(/https:\/\/[a-z0-9-]+\.yourdomain\.com\/bookings\//);
  });
});

describe('reminders', () => {
  it('queues the 24-hour and 2-hour reminders in the right windows', async () => {
    const { appointmentId } = await seed();
    const db = createDb(env.DB);
    const day = await dueReminders(db, START - 24 * 3_600_000 - 5 * 60_000);
    expect(day.filter((j) => j.appointmentId === appointmentId)).toEqual([
      expect.objectContaining({ type: 'appointment.reminder', reminder: '24h' }),
    ]);
    const soon = await dueReminders(db, START - 2 * 3_600_000);
    expect(soon.filter((j) => j.appointmentId === appointmentId)).toEqual([
      expect.objectContaining({ reminder: '2h' }),
    ]);
    const never = await dueReminders(db, START - 5 * 3_600_000);
    expect(never.filter((j) => j.appointmentId === appointmentId)).toEqual([]);
  });
});

describe('unpaid card bookings', () => {
  const makeUnpaid = async (ageMs: number, pendingPageAgeMs?: number) => {
    const { tenantId, appointmentId } = await seed('pending_payment');
    const now = Date.now();
    await env.DB.prepare(
      `UPDATE appointments SET payment_method = 'card', created_at = ? WHERE id = ?`,
    )
      .bind(now - ageMs, appointmentId)
      .run();
    if (pendingPageAgeMs !== undefined) {
      await env.DB.prepare(
        `INSERT INTO payments (id, tenant_id, appointment_id, provider, provider_ref, amount_minor, currency, status, created_at)
         VALUES (?, ?, ?, 'stripe', ?, 100, 'PKR', 'pending', ?)`,
      )
        .bind(
          `${appointmentId}P`,
          tenantId,
          appointmentId,
          `cs_${appointmentId}`,
          now - pendingPageAgeMs,
        )
        .run();
    }
    return { appointmentId, now };
  };
  const statusOf = (id: string) =>
    env.DB.prepare('SELECT status FROM appointments WHERE id = ?')
      .bind(id)
      .first<{ status: string }>();

  it('gives the time back when nobody paid', async () => {
    const { appointmentId, now } = await makeUnpaid(UNPAID_GRACE_MS + 60_000);
    expect(await releaseUnpaidBookings(createDb(env.DB), now)).toBeGreaterThanOrEqual(1);
    expect((await statusOf(appointmentId))?.status).toBe('cancelled');
  });

  it('leaves a recent booking, and one whose payment page is still open', async () => {
    const recent = await makeUnpaid(5 * 60_000);
    const open = await makeUnpaid(UNPAID_GRACE_MS + 60_000, 10 * 60_000);
    await releaseUnpaidBookings(createDb(env.DB), recent.now);
    expect((await statusOf(recent.appointmentId))?.status).toBe('pending_payment');
    expect((await statusOf(open.appointmentId))?.status).toBe('pending_payment');
  });

  it('never touches pay-at-clinic or paid bookings', async () => {
    const { appointmentId } = await seed('confirmed');
    await env.DB.prepare('UPDATE appointments SET created_at = 1 WHERE id = ?')
      .bind(appointmentId)
      .run();
    await releaseUnpaidBookings(createDb(env.DB), Date.now());
    expect((await statusOf(appointmentId))?.status).toBe('confirmed');
  });
});

/** A browser's side of web push: its own key pair, so the test can open what we send. */
const makeDevice = async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(
    (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer,
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, publicRaw, auth, p256dh: toBase64Url(publicRaw), authText: toBase64Url(auth) };
};

const hkdf = async (secret: Uint8Array, salt: Uint8Array, info: Uint8Array, bytes: number) => {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8),
  );
};

/** Opens a message the way a browser does (RFC 8291). */
const openMessage = async (device: Awaited<ReturnType<typeof makeDevice>>, body: Uint8Array) => {
  const salt = body.slice(0, 16);
  const idLength = body[20] ?? 0;
  const serverPublic = body.slice(21, 21 + idLength);
  const cipher = body.slice(21 + idLength);
  const serverKey = await crypto.subtle.importKey(
    'raw',
    serverPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: serverKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      device.pair.privateKey,
      256,
    ),
  );
  const enc = new TextEncoder();
  const info = new Uint8Array([
    ...enc.encode('WebPush: info\0'),
    ...device.publicRaw,
    ...serverPublic,
  ]);
  const ikm = await hkdf(shared, device.auth, info, 32);
  const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, aes, cipher),
  );
  return JSON.parse(new TextDecoder().decode(plain.slice(0, plain.length - 1)));
};

const makeVapid = async (): Promise<VapidKeys> => {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
  ])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey;
  const publicKey = toBase64Url(
    new Uint8Array([4, ...fromBase64Url(jwk.x ?? ''), ...fromBase64Url(jwk.y ?? '')]),
  );
  return { publicKey, privateKey: jwk.d ?? '', subject: 'mailto:test@example.com' };
};

describe('team push notifications', () => {
  beforeEach(() => {
    n += 100;
  });

  const addMember = async (tenantId: string, userId: string, role: string) => {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, 'User', 'x')`,
      ).bind(userId, `${userId}@example.com`),
      env.DB.prepare(`INSERT INTO memberships (user_id, tenant_id, role) VALUES (?, ?, ?)`).bind(
        userId,
        tenantId,
        role,
      ),
    ]);
  };
  const subscribe = async (
    tenantId: string,
    userId: string,
    device: Awaited<ReturnType<typeof makeDevice>>,
    endpoint: string,
  ) =>
    env.DB.prepare(
      `INSERT INTO push_subscriptions (id, tenant_id, user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?, ?)`,
    )
      .bind(`${endpoint}-id`, tenantId, userId, endpoint, device.p256dh, device.authText)
      .run();

  it('sends an encrypted notification to the front desk that the device can open', async () => {
    const { tenantId, appointmentId } = await seed();
    const device = await makeDevice();
    await addMember(tenantId, `${tenantId}U1`, 'owner');
    await subscribe(tenantId, `${tenantId}U1`, device, `https://push.example.com/${tenantId}`);
    const seen: { url: string; headers: Headers; body: Uint8Array }[] = [];
    const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seen.push({
        url: String(input),
        headers: new Headers(init?.headers),
        body: init?.body as Uint8Array,
      });
      return new Response(null, { status: 201 });
    }) as typeof fetch;

    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      { ...deps(fetcher), vapid: await makeVapid() },
    );

    expect(seen).toHaveLength(1);
    expect(seen[0]?.headers.get('authorization')).toMatch(/^vapid t=.+\..+\..+, k=.+$/);
    const message = await openMessage(device, seen[0]?.body ?? new Uint8Array());
    expect(message.title).toBe('New booking');
    expect(message.body).toContain('Dr. Sara');
    // No client name or treatment on a lock screen.
    expect(JSON.stringify(message)).not.toContain('Fatima');
    expect(JSON.stringify(message)).not.toContain('HydraFacial');
    expect(await sentRows(appointmentId)).toEqual([
      { channel: 'push', status: 'sent', template: 'confirmation' },
    ]);

    // Retrying the same job does not notify twice.
    await dispatch(
      { type: 'appointment.confirmed', tenantId, appointmentId },
      { ...deps(fetcher), vapid: await makeVapid() },
    );
    expect(seen).toHaveLength(1);
  });

  it('forgets a device that has unsubscribed, and never notifies other businesses', async () => {
    const a = await seed();
    const b = await seed();
    const device = await makeDevice();
    await addMember(a.tenantId, `${a.tenantId}U1`, 'manager');
    await addMember(b.tenantId, `${b.tenantId}U1`, 'owner');
    await subscribe(a.tenantId, `${a.tenantId}U1`, device, 'https://push.example.com/gone');
    await subscribe(b.tenantId, `${b.tenantId}U1`, device, 'https://push.example.com/other');
    const urls: string[] = [];
    const fetcher = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(null, { status: 410 });
    }) as typeof fetch;

    await dispatch(
      { type: 'appointment.confirmed', tenantId: a.tenantId, appointmentId: a.appointmentId },
      { ...deps(fetcher), vapid: await makeVapid() },
    );

    expect(urls).toEqual(['https://push.example.com/gone']);
    const left = await env.DB.prepare(
      `SELECT endpoint FROM push_subscriptions WHERE endpoint LIKE '%/gone' OR endpoint LIKE '%/other'`,
    ).all<{
      endpoint: string;
    }>();
    expect(left.results.map((r) => r.endpoint)).toEqual(['https://push.example.com/other']);
  });

  it('asks the queue to retry when the push service is down', async () => {
    const { tenantId, appointmentId } = await seed();
    const device = await makeDevice();
    await addMember(tenantId, `${tenantId}U1`, 'owner');
    await subscribe(tenantId, `${tenantId}U1`, device, `https://push.example.com/${tenantId}`);
    const fetcher = (async () => new Response('busy', { status: 503 })) as typeof fetch;
    await expect(
      dispatch(
        { type: 'appointment.confirmed', tenantId, appointmentId },
        { ...deps(fetcher), vapid: await makeVapid() },
      ),
    ).rejects.toBeInstanceOf(RetryLater);
  });
});
