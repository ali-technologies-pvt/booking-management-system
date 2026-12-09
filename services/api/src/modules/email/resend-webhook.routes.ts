import { Hono } from 'hono';
import { eq, sql } from 'drizzle-orm';
import { clients, emailSuppressions, notifications } from '@platform/db';
import { verifyResendWebhook, type ResendEmailEvent } from '@platform/email';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';

/**
 * Resend calls this when an email hard-bounces or the reader marks it as spam. The address is
 * then never emailed again (protecting quickslogix.com's reputation for every business), the
 * delivery log shows the real outcome, and a spam report also stops that person's offers.
 */
export const resendWebhookRoutes = new Hono<AppEnv>().post('/webhooks/resend', async (c) => {
  const secret = c.env.RESEND_WEBHOOK_SECRET;
  if (!secret) throw new AppError('NOT_FOUND', 'Not found');
  const body = await c.req.text();
  const valid = await verifyResendWebhook(
    secret,
    {
      id: c.req.header('svix-id') ?? null,
      timestamp: c.req.header('svix-timestamp') ?? null,
      signature: c.req.header('svix-signature') ?? null,
    },
    body,
  );
  if (!valid) throw new AppError('VALIDATION_FAILED', 'Signature check failed');

  let event: ResendEmailEvent;
  try {
    event = JSON.parse(body) as ResendEmailEvent;
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Not valid JSON');
  }
  await handleResendEvent(c.var.db, event);
  return c.json({ data: { received: true } });
});

type Db = AppEnv['Variables']['db'];

export const handleResendEvent = async (db: Db, event: ResendEmailEvent): Promise<void> => {
  const bounce = event.data?.bounce;
  const reason =
    event.type === 'email.complained'
      ? ('complained' as const)
      : // A temporary bounce (full mailbox, server down) may work next time.
        event.type === 'email.bounced' && bounce?.type !== 'Temporary'
        ? ('bounced' as const)
        : null;
  if (!reason) return;

  const detail =
    reason === 'complained'
      ? 'Marked the email as spam'
      : (bounce?.message ?? bounce?.subType ?? 'Bounced').slice(0, 300);
  const addresses = (event.data?.to ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean);

  for (const email of addresses) {
    await db
      .insert(emailSuppressions)
      .values({ email, reason, detail })
      .onConflictDoUpdate({ target: emailSuppressions.email, set: { reason, detail } })
      .run();
    if (reason === 'complained') {
      await db
        .update(clients)
        .set({ marketingConsent: false })
        .where(sql`lower(${clients.email}) = ${email}`)
        .run();
    }
  }
  if (event.data?.email_id) {
    await db
      .update(notifications)
      .set({
        status: 'failed',
        error: reason === 'complained' ? 'Reported as spam' : `Bounced: ${detail}`,
      })
      .where(eq(notifications.providerRef, event.data.email_id))
      .run();
  }
};
