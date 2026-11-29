import { eq } from 'drizzle-orm';
import type { NotificationJob } from '@platform/contracts';
import { tenants, type Database } from '@platform/db';
import { sendEmail, type EmailSettings } from './channels/email';
import type { Fetcher } from './channels/types';
import { RetryLater } from './dispatch';

export type AccountEmailJob = Extract<NotificationJob, { type: 'account.email' }>;

export const accountEmailText = (job: AccountEmailJob, businessName: string) =>
  job.purpose === 'verify'
    ? {
        subject: `Confirm your email for ${businessName}`,
        text: [
          `Hi ${job.name},`,
          '',
          `Thanks for making an account with ${businessName}. Please confirm your email address:`,
          job.link,
          '',
          'The link works for 3 days.',
        ].join('\n'),
      }
    : {
        subject: `Reset your ${businessName} password`,
        text: [
          `Hi ${job.name},`,
          '',
          'Someone asked to reset the password for your account. To choose a new one, open:',
          job.link,
          '',
          'The link works for 1 hour. If this was not you, you can ignore this email.',
        ].join('\n'),
      };

/** Sends one account email. Without an email service there is nothing to send it with. */
export const sendAccountEmail = async (
  job: AccountEmailJob,
  deps: { db: Database; email: EmailSettings | null; fetcher?: Fetcher },
): Promise<void> => {
  if (!deps.email) {
    console.warn('account email skipped: RESEND_API_KEY or EMAIL_FROM is not set');
    return;
  }
  const tenant = await deps.db
    .select({ name: tenants.name })
    .from(tenants)
    .where(eq(tenants.id, job.tenantId))
    .get();
  const businessName = tenant?.name ?? 'your clinic';
  const { subject, text } = accountEmailText(job, businessName);
  const result = await sendEmail(
    deps.email,
    { to: job.to, subject, text, replyToName: businessName },
    deps.fetcher,
  );
  if (!result.ok && result.retryable) throw new RetryLater();
};
