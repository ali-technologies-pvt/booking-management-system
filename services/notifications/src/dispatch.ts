import { and, eq } from 'drizzle-orm';
import {
  manageBookingUrl,
  type NotificationJob,
  type SmsConfig,
  type WhatsappConfig,
} from '@platform/contracts';
import {
  appointments,
  branches,
  clients,
  notifications,
  services,
  staff,
  tenantIntegrations,
  tenants,
  type Database,
} from '@platform/db';
import { decryptJson, signBookingLink } from '@platform/secrets';
import { ulid } from 'ulid';
import { sendEmail, type EmailSettings } from './channels/email';
import { sendSms } from './channels/sms';
import type { Fetcher, SendResult } from './channels/types';
import type { VapidKeys } from './channels/webpush';
import { sendWhatsappTemplate } from './channels/whatsapp';
import { pushToTeam } from './team-push';
import {
  emailSubject,
  formatWhen,
  textMessage,
  whatsappParameters,
  type BookingDetails,
  type MessageKind,
} from './messages';

export interface DispatchDeps {
  db: Database;
  encryptionKey: string;
  email: EmailSettings | null;
  /** Where Client Portals live (CLIENT_PORTAL_URL). Without it, messages carry no manage link. */
  clientPortalUrl?: string;
  /** Without keys, nobody on the team is notified on their devices. */
  vapid?: VapidKeys | null;
  fetcher?: Fetcher;
}

/** Thrown when a provider had a temporary problem; the queue will try the job again later. */
export class RetryLater extends Error {}

export type AppointmentJob = Exclude<NotificationJob, { type: 'account.email' }>;

const kindFor = (job: AppointmentJob): MessageKind => {
  if (job.type === 'appointment.confirmed') return 'confirmation';
  if (job.type === 'appointment.cancelled') return 'cancellation';
  return job.reminder === '24h' ? 'reminder_24h' : 'reminder_2h';
};

/** A reminder for a cancelled visit, or a confirmation for a cancelled one, must not go out. */
const statusAllows = (kind: MessageKind, status: string): boolean =>
  kind === 'cancellation' ? status === 'cancelled' : status === 'confirmed';

/**
 * Sends every message one job calls for:
 *  - WhatsApp from the business's own number if connected, otherwise SMS, with SMS as
 *    the fallback when WhatsApp refuses the message;
 *  - an email when the platform email service is configured.
 * Each (booking, message, channel) is sent at most once, even if the job is retried.
 */
export const dispatch = async (job: AppointmentJob, deps: DispatchDeps): Promise<void> => {
  const kind = kindFor(job);
  const booking = await loadBooking(deps.db, job.tenantId, job.appointmentId);
  if (!booking || !statusAllows(kind, booking.status)) return;
  if (deps.clientPortalUrl && kind !== 'cancellation') {
    booking.details.manageUrl = manageBookingUrl(
      deps.clientPortalUrl,
      booking.slug,
      job.appointmentId,
      await signBookingLink(job.appointmentId, deps.encryptionKey),
    );
  }

  const integrations = await loadIntegrations(deps.db, deps.encryptionKey, job.tenantId);
  const log = logger(deps.db, job.tenantId, job.appointmentId, kind);
  let retry = false;

  // Chat channel: WhatsApp first, SMS as fallback.
  if (!(await log.alreadySent('whatsapp')) && !(await log.alreadySent('sms'))) {
    let delivered = false;
    if (integrations.whatsapp) {
      const template =
        integrations.whatsapp.templates[
          kind === 'confirmation'
            ? 'confirmation'
            : kind === 'cancellation'
              ? 'cancellation'
              : 'reminder'
        ];
      const result = await sendWhatsappTemplate(
        integrations.whatsapp,
        booking.details.clientPhone,
        template,
        whatsappParameters(booking.details),
        deps.fetcher,
      );
      await log.record('whatsapp', booking.details.clientPhone, result);
      delivered = result.ok;
      if (!result.ok && result.retryable) retry = true;
    }
    if (!delivered && !retry && integrations.sms) {
      const result = await sendSms(
        integrations.sms,
        booking.details.clientPhone,
        textMessage(kind, booking.details),
        deps.fetcher,
      );
      await log.record('sms', booking.details.clientPhone, result);
      if (!result.ok && result.retryable) retry = true;
    }
  }

  if (deps.email && !(await log.alreadySent('email'))) {
    const result = await sendEmail(
      deps.email,
      {
        to: booking.details.clientEmail,
        subject: emailSubject(kind, booking.details),
        text: textMessage(kind, booking.details),
        replyToName: booking.details.businessName,
      },
      deps.fetcher,
    );
    await log.record('email', booking.details.clientEmail, result);
    if (!result.ok && result.retryable) retry = true;
  }

  // The team hears about online bookings on their own devices.
  if (
    deps.vapid &&
    booking.source === 'online' &&
    (kind === 'confirmation' || kind === 'cancellation') &&
    !(await log.alreadySent('push'))
  ) {
    const pushed = await pushToTeam(deps.db, deps.vapid, {
      tenantId: job.tenantId,
      staffUserId: booking.staffUserId,
      payload: {
        title: kind === 'confirmation' ? 'New booking' : 'Booking cancelled',
        // No client name or treatment: lock screens are visible to others (HIPAA, UK GDPR).
        body: `${formatWhen(booking.details)} with ${booking.details.staffName}`,
        url: '/calendar',
      },
      fetcher: deps.fetcher,
    });
    if (pushed.delivered > 0) {
      await log.record('push', `${pushed.delivered} devices`, { ok: true, providerRef: null });
    } else if (pushed.retry) {
      retry = true;
    } else if (pushed.failed > 0) {
      await log.record('push', 'team devices', { ok: false, retryable: false, error: 'rejected' });
    }
  }

  if (retry) throw new RetryLater(`Temporary provider failure for ${job.appointmentId}`);
};

const loadBooking = async (db: Database, tenantId: string, appointmentId: string) => {
  const row = await db
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      slug: tenants.slug,
      businessName: tenants.name,
      country: tenants.country,
      timeZone: branches.timezone,
      clientName: clients.name,
      clientPhone: clients.phone,
      clientEmail: clients.email,
      serviceName: services.name,
      staffName: staff.displayName,
      source: appointments.source,
      staffUserId: staff.userId,
    })
    .from(appointments)
    .innerJoin(tenants, eq(tenants.id, appointments.tenantId))
    .innerJoin(branches, eq(branches.id, appointments.branchId))
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(staff, eq(staff.id, appointments.staffId))
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.id, appointmentId)))
    .get();
  if (!row) return null;
  const { status, slug, source, staffUserId, ...rest } = row;
  const details: BookingDetails = rest;
  return { status, slug, source, staffUserId, details };
};

const loadIntegrations = async (db: Database, key: string, tenantId: string) => {
  const rows = await db
    .select()
    .from(tenantIntegrations)
    .where(and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.status, 'active')))
    .all();
  const whatsappRow = rows.find((r) => r.kind === 'whatsapp');
  const smsRow = rows.find((r) => r.kind === 'sms');
  return {
    whatsapp: whatsappRow
      ? await decryptJson<WhatsappConfig>(whatsappRow.configEncrypted, key)
      : null,
    sms: smsRow ? await decryptJson<SmsConfig>(smsRow.configEncrypted, key) : null,
  };
};

type Channel = 'whatsapp' | 'sms' | 'email' | 'push';

const logger = (db: Database, tenantId: string, appointmentId: string, template: MessageKind) => ({
  alreadySent: async (channel: Channel) =>
    Boolean(
      await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.tenantId, tenantId),
            eq(notifications.appointmentId, appointmentId),
            eq(notifications.template, template),
            eq(notifications.channel, channel),
            eq(notifications.status, 'sent'),
          ),
        )
        .get(),
    ),
  record: async (channel: Channel, recipient: string, result: SendResult) => {
    await db.insert(notifications).values({
      id: ulid(),
      tenantId,
      appointmentId,
      channel,
      template,
      recipient,
      status: result.ok ? 'sent' : 'failed',
      providerRef: result.ok ? result.providerRef : null,
      error: result.ok ? null : result.error,
    });
    // A rejected credential (not a temporary outage) is shown to the owner in settings.
    if (!result.ok && !result.retryable && (channel === 'whatsapp' || channel === 'sms')) {
      await db
        .update(tenantIntegrations)
        .set({ status: 'failed', updatedAt: Date.now() })
        .where(
          and(eq(tenantIntegrations.tenantId, tenantId), eq(tenantIntegrations.kind, channel)),
        );
    }
  },
});
