import { eq } from 'drizzle-orm';
import {
  brandingSchema,
  currentBranding,
  defaultBranding,
  type NotificationJob,
} from '@platform/contracts';
import { tenants, type Database } from '@platform/db';
import { accountEmail, sendEmail, type EmailSettings, type Fetcher } from '@platform/email';
import { RetryLater } from './dispatch';

export type AccountEmailJob = Extract<NotificationJob, { type: 'account.email' }>;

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
    .select({ name: tenants.name, branding: tenants.branding })
    .from(tenants)
    .where(eq(tenants.id, job.tenantId))
    .get();
  const name = tenant?.name ?? 'your clinic';
  const look = currentBranding(brandingSchema.catch(defaultBranding).parse(tenant?.branding));
  const email = accountEmail({
    purpose: job.purpose,
    brand: { name, color: look.primaryColor, logoUrl: look.logoUrl },
    name: job.name,
    link: job.link,
  });
  const result = await sendEmail(
    deps.email,
    { to: job.to, ...email, fromName: name },
    deps.fetcher,
  );
  if (!result.ok && result.retryable) throw new RetryLater();
};
