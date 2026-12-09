import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { signResendWebhook, verifyResendWebhook } from '@platform/email';
import { newId } from '../src/lib/ids';
import { signUp } from './helpers';

const SECRET = 'whsec_CQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJ';

const post = async (event: unknown, secret = SECRET) => {
  const body = JSON.stringify(event);
  const id = `msg_${newId()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  return exports.default.fetch('https://api.localhost/v1/webhooks/resend', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'svix-id': id,
      'svix-timestamp': timestamp,
      'svix-signature': await signResendWebhook(secret, id, timestamp, body),
    },
    body,
  });
};

const suppression = (email: string) =>
  env.DB.prepare('SELECT reason, detail FROM email_suppressions WHERE email = ?')
    .bind(email)
    .first<{ reason: string; detail: string | null }>();

describe('Resend webhook', () => {
  it('checks the signature and its age', async () => {
    const ok = await signResendWebhook(SECRET, 'msg_1', '1000', '{}');
    const headers = { id: 'msg_1', timestamp: '1000', signature: `v1,bogus ${ok}` };
    expect(await verifyResendWebhook(SECRET, headers, '{}', 1000)).toBe(true);
    expect(await verifyResendWebhook(SECRET, headers, '{"a":1}', 1000)).toBe(false);
    expect(await verifyResendWebhook(SECRET, headers, '{}', 1000 + 600)).toBe(false);
    const wrong = await post(
      { type: 'email.bounced', data: { to: ['x@example.com'] } },
      'whsec_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    );
    expect(wrong.status).toBe(400);
  });

  it('blocks hard bounces, ignores soft ones, and marks the delivery as failed', async () => {
    const { session } = await signUp();
    const ref = `re_${newId()}`;
    await env.DB.prepare(
      "INSERT INTO notifications (id, tenant_id, channel, template, recipient, status, provider_ref) VALUES (?, ?, 'email', 'confirmation', 'gone@example.com', 'sent', ?)",
    )
      .bind(newId(), session.tenant.id, ref)
      .run();

    const soft = await post({
      type: 'email.bounced',
      data: { email_id: 'other', to: ['full@example.com'], bounce: { type: 'Temporary' } },
    });
    expect(soft.status).toBe(200);
    expect(await suppression('full@example.com')).toBeNull();

    const hard = await post({
      type: 'email.bounced',
      data: {
        email_id: ref,
        to: ['Gone@Example.com'],
        bounce: { type: 'Permanent', subType: 'General', message: 'Mailbox does not exist' },
      },
    });
    expect(hard.status).toBe(200);
    expect(await suppression('gone@example.com')).toEqual({
      reason: 'bounced',
      detail: 'Mailbox does not exist',
    });
    const row = await env.DB.prepare(
      'SELECT status, error FROM notifications WHERE provider_ref = ?',
    )
      .bind(ref)
      .first<{ status: string; error: string }>();
    expect(row).toEqual({ status: 'failed', error: 'Bounced: Mailbox does not exist' });
  });

  it('stops offers to someone who reported spam', async () => {
    const { session } = await signUp();
    const clientId = newId();
    await env.DB.prepare(
      "INSERT INTO clients (id, tenant_id, name, email, phone, marketing_consent) VALUES (?, ?, 'Sara', 'spam@example.com', '+923001112223', 1)",
    )
      .bind(clientId, session.tenant.id)
      .run();
    const res = await post({ type: 'email.complained', data: { to: ['spam@example.com'] } });
    expect(res.status).toBe(200);
    expect((await suppression('spam@example.com'))?.reason).toBe('complained');
    const client = await env.DB.prepare('SELECT marketing_consent AS c FROM clients WHERE id = ?')
      .bind(clientId)
      .first<{ c: number }>();
    expect(client?.c).toBe(0);
  });
});
