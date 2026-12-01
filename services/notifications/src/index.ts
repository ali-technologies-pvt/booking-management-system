import { notificationJobSchema, type NotificationJob } from '@platform/contracts';
import { createDb, suppressedEmails } from '@platform/db';
import { emailSettingsFromEnv } from '@platform/email';
import { sendAccountEmail } from './account-email';
import { sendCampaignBatch } from './campaigns';
import { dispatch, RetryLater } from './dispatch';
import { dueReminders, releaseUnpaidBookings } from './reminders';

export interface Env {
  DB: D1Database;
  NOTIFICATIONS: Queue<NotificationJob>;
  ENCRYPTION_KEY: string;
  /** Optional: without it, email is skipped and only WhatsApp/SMS go out. */
  RESEND_API_KEY?: string;
  /** Brevo key (free plan, 300 a day). Used instead of Resend when set. */
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Where Client Portals live, e.g. https://yourdomain.com. Used for "manage booking" links. */
  CLIENT_PORTAL_URL?: string;
  /** Where the Business Portal lives, for the "Open calendar" button in new-booking emails. */
  BUSINESS_PORTAL_URL?: string;
  /** The API's public address, for "stop these emails" links in offers. */
  API_PUBLIC_URL?: string;
  /** Optional: without these, team notifications on phones and computers are skipped. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}

export default {
  /** Sends the messages for each queued job. Temporary failures retry with a growing delay. */
  async queue(batch: MessageBatch<unknown>, env: Env): Promise<void> {
    const db = createDb(env.DB);
    const settings = emailSettingsFromEnv(env);
    const email = settings
      ? { ...settings, suppressed: (addresses: string[]) => suppressedEmails(db, addresses) }
      : null;

    for (const message of batch.messages) {
      const parsed = notificationJobSchema.safeParse(message.body);
      if (!parsed.success) {
        console.error('dropping malformed notification job', JSON.stringify(message.body));
        message.ack();
        continue;
      }
      try {
        if (parsed.data.type === 'campaign.send') {
          const next = await sendCampaignBatch(parsed.data, {
            db,
            encryptionKey: env.ENCRYPTION_KEY,
            email,
            clientPortalUrl: env.CLIENT_PORTAL_URL,
            apiPublicUrl: env.API_PUBLIC_URL,
          });
          if (next) await env.NOTIFICATIONS.send(next);
          message.ack();
          continue;
        }
        if (parsed.data.type === 'account.email') {
          await sendAccountEmail(parsed.data, { db, email });
          message.ack();
          continue;
        }
        await dispatch(parsed.data, {
          db,
          encryptionKey: env.ENCRYPTION_KEY,
          email,
          clientPortalUrl: env.CLIENT_PORTAL_URL,
          businessPortalUrl: env.BUSINESS_PORTAL_URL,
          vapid:
            env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
              ? {
                  publicKey: env.VAPID_PUBLIC_KEY,
                  privateKey: env.VAPID_PRIVATE_KEY,
                  subject: env.VAPID_SUBJECT ?? 'mailto:support@example.com',
                }
              : null,
        });
        message.ack();
      } catch (error) {
        const delaySeconds = Math.min(60 * 2 ** message.attempts, 3600);
        if (!(error instanceof RetryLater)) console.error('notification failed', String(error));
        message.retry({ delaySeconds });
      }
    }
  },

  /** Every 15 minutes: queue the 24-hour and 2-hour reminders that are now due. */
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const db = createDb(env.DB);
    await releaseUnpaidBookings(db, controller.scheduledTime);
    const jobs = await dueReminders(db, controller.scheduledTime);
    if (jobs.length > 0) await env.NOTIFICATIONS.sendBatch(jobs.map((body) => ({ body })));
  },
} satisfies ExportedHandler<Env>;
