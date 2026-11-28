import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { createDb } from '@platform/db';
import { encryptJson, signBookingLink } from '@platform/secrets';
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
    expect(JSON.parse(net.calls[0]?.body ?? '{}').subject).toContain('Booking confirmed');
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
