import { and, eq } from 'drizzle-orm';
import {
  businessProfileSchema,
  brandingSchema,
  currentBranding,
  clientPortalUrl,
  defaultBranding,
  defaultTenantSettings,
  manageBookingUrl,
  tenantSettingsSchema,
  type NotificationJob,
  type SmsConfig,
  type WhatsappConfig,
} from '@platform/contracts';
import {
  appointments,
  branches,
  clients,
  memberships,
  notifications,
  services,
  staff,
  tenantIntegrations,
  tenants,
  users,
  type Database,
} from '@platform/db';
import { decryptJson, signBookingLink } from '@platform/secrets';
import { ulid } from 'ulid';
import {
  bookingEmail,
  sendEmail,
  teamBookingEmail,
  type BookingEmailData,
  type EmailSettings,
} from '@platform/email';
import { sendSms } from './channels/sms';
import type { Fetcher, SendResult } from './channels/types';
import type { VapidKeys } from './channels/webpush';
import { sendWhatsappTemplate } from './channels/whatsapp';
import { pushToTeam } from './team-push';
import { formsDue } from './forms';
import {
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
  /** Where the Business Portal lives (BUSINESS_PORTAL_URL), for the "Open calendar" button. */
  businessPortalUrl?: string;
  /** Without keys, nobody on the team is notified on their devices. */
  vapid?: VapidKeys | null;
  fetcher?: Fetcher;
}

/** Thrown when a provider had a temporary problem; the queue will try the job again later. */
export class RetryLater extends Error {}

export type AppointmentJob = Exclude<NotificationJob, { type: 'account.email' | 'campaign.send' }>;

const kindFor = (job: AppointmentJob): MessageKind => {
  if (job.type === 'appointment.confirmed') return 'confirmation';
  if (job.type === 'appointment.cancelled') return 'cancellation';
  if (job.type === 'appointment.rescheduled') return 'rescheduled';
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
  // A later move replaced this one: only the newest time is worth telling the client about.
  if (
    job.type === 'appointment.rescheduled' &&
    Date.parse(job.startsAt) !== booking.details.startsAt
  ) {
    return;
  }
  if (deps.clientPortalUrl && kind !== 'cancellation') {
    booking.details.manageUrl = manageBookingUrl(
      deps.clientPortalUrl,
      booking.slug,
      job.appointmentId,
      await signBookingLink(job.appointmentId, deps.encryptionKey),
    );
    // Consent and medical forms still to fill in ride along with the confirmation and reminder.
    if (kind === 'confirmation' || kind === 'rescheduled' || kind === 'reminder_24h') {
      const due = await formsDue(deps.db, job.tenantId, job.appointmentId).catch(() => 0);
      if (due > 0) {
        booking.details.formsDue = due;
        booking.details.formsUrl = `${booking.details.manageUrl}#forms`;
      }
    }
  }

  const integrations = withBranchSenders(
    await loadIntegrations(deps.db, deps.encryptionKey, job.tenantId),
    booking.senders,
  );
  // Each move is its own message, so a second move is not mistaken for a repeat of the first.
  const template = kind === 'rescheduled' ? `rescheduled@${booking.details.startsAt}` : kind;
  const log = logger(deps.db, job.tenantId, job.appointmentId, template);
  let retry = false;

  // Chat channel: WhatsApp first, SMS as fallback.
  if (!(await log.alreadySent('whatsapp')) && !(await log.alreadySent('sms'))) {
    let delivered = false;
    if (integrations.whatsapp) {
      const template =
        integrations.whatsapp.templates[
          kind === 'confirmation' || kind === 'rescheduled'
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

  if (deps.email && hasEmail(booking.details.clientEmail) && !(await log.alreadySent('email'))) {
    const email = bookingEmail(emailData(kind, booking, deps.clientPortalUrl));
    const result = await sendEmail(
      deps.email,
      {
        to: booking.details.clientEmail,
        ...email,
        fromName: booking.details.businessName,
        replyTo: booking.business.email,
      },
      deps.fetcher,
    );
    await log.record('email', booking.details.clientEmail, result);
    if (!result.ok && result.retryable) retry = true;
  }

  // The business hears about online bookings and cancellations by email too, unless switched off.
  const teamLog = logger(deps.db, job.tenantId, job.appointmentId, `team_${kind}`);
  if (
    deps.email &&
    booking.source === 'online' &&
    (kind === 'confirmation' || kind === 'cancellation') &&
    booking.business.emailNewBookings &&
    !(await teamLog.alreadySent('email'))
  ) {
    const to = booking.business.email ?? (await ownerEmail(deps.db, job.tenantId));
    if (to) {
      const d = booking.details;
      const email = teamBookingEmail({
        event: kind === 'confirmation' ? 'booked' : 'cancelled',
        brand: booking.business.brand,
        country: d.country,
        timeZone: d.timeZone,
        clientName: d.clientName,
        clientPhone: d.clientPhone,
        clientEmail: d.clientEmail,
        serviceName: d.serviceName,
        staffName: d.staffName,
        startsAt: d.startsAt,
        endsAt: booking.endsAt,
        calendarUrl: deps.businessPortalUrl
          ? `${deps.businessPortalUrl.replace(/\/+$/, '')}/calendar`
          : null,
      });
      const result = await sendEmail(deps.email, { to, ...email }, deps.fetcher);
      await teamLog.record('email', to, result);
      if (!result.ok && result.retryable) retry = true;
    }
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

const hasEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

type LoadedBooking = NonNullable<Awaited<ReturnType<typeof loadBooking>>>;

const emailData = (
  kind: MessageKind,
  booking: LoadedBooking,
  portalUrl: string | undefined,
): BookingEmailData => {
  const d = booking.details;
  const address = booking.business.address;
  return {
    kind,
    brand: booking.business.brand,
    country: d.country,
    timeZone: d.timeZone,
    clientName: d.clientName,
    serviceName: booking.packageName ? `${d.serviceName}, ${booking.packageName}` : d.serviceName,
    staffName: d.staffName,
    startsAt: d.startsAt,
    endsAt: booking.endsAt,
    appointmentId: booking.id,
    address,
    phone: booking.business.phone,
    manageUrl: d.manageUrl ?? null,
    formsDue: d.formsDue ?? 0,
    formsUrl: d.formsUrl ?? null,
    bookUrl: portalUrl ? clientPortalUrl(portalUrl, booking.slug) : null,
    directionsUrl:
      booking.business.mapUrl ??
      (address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.businessName}, ${address}`)}`
        : null),
    cancellationHours: booking.business.cancellationHours,
  };
};

/** The first owner's sign-in email, used when the business has no contact email on its profile. */
const ownerEmail = async (db: Database, tenantId: string): Promise<string | null> => {
  const row = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, 'owner')))
    .get();
  return row?.email ?? null;
};

const loadBooking = async (db: Database, tenantId: string, appointmentId: string) => {
  const row = await db
    .select({
      id: appointments.id,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      packageName: appointments.packageName,
      branding: tenants.branding,
      settings: tenants.settings,
      profile: tenants.profile,
      branchAddress: branches.address,
      branchCity: branches.city,
      branchRegion: branches.region,
      branchPhone: branches.phone,
      branchMapUrl: branches.mapUrl,
      branchName: branches.name,
      branchIsDefault: branches.isDefault,
      branchWhatsapp: branches.whatsappPhoneNumberId,
      branchSmsFrom: branches.smsFrom,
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
  const {
    id,
    status,
    slug,
    source,
    staffUserId,
    endsAt,
    packageName,
    branding,
    settings,
    profile,
    branchAddress,
    branchCity,
    branchRegion,
    branchPhone,
    branchMapUrl,
    branchName,
    branchIsDefault,
    branchWhatsapp,
    branchSmsFrom,
    ...rest
  } = row;
  // A second location names itself in messages ("Glow Clinic, DHA Lahore") and gives its own
  // address and phone, so the client goes to the right door.
  const ownAddress = [branchAddress, branchCity, branchRegion].filter(Boolean).join(', ') || null;
  const details: BookingDetails = branchIsDefault
    ? rest
    : { ...rest, businessName: `${rest.businessName}, ${branchName}` };
  const look = currentBranding(brandingSchema.catch(defaultBranding).parse(branding));
  const info = businessProfileSchema.catch(businessProfileSchema.parse({})).parse(profile);
  const rules = tenantSettingsSchema.catch(defaultTenantSettings).parse(settings);
  const business = {
    brand: { name: rest.businessName, color: look.primaryColor, logoUrl: look.logoUrl },
    email: info.email,
    address: branchIsDefault ? (info.address ?? ownAddress) : (ownAddress ?? info.address),
    phone: branchIsDefault ? (info.phone ?? branchPhone) : (branchPhone ?? info.phone),
    mapUrl: branchIsDefault ? (info.mapUrl ?? branchMapUrl) : (branchMapUrl ?? info.mapUrl),
    cancellationHours: rules.cancellationHours,
    emailNewBookings: rules.emailNewBookings !== false,
  };
  const senders = { whatsappPhoneNumberId: branchWhatsapp, smsFrom: branchSmsFrom };
  return {
    id,
    status,
    slug,
    source,
    staffUserId,
    endsAt,
    packageName,
    details,
    business,
    senders,
  };
};

/** A branch can send from its own number under the business's WhatsApp and SMS accounts. */
const withBranchSenders = (
  found: { whatsapp: WhatsappConfig | null; sms: SmsConfig | null },
  senders: { whatsappPhoneNumberId: string | null; smsFrom: string | null },
) => ({
  whatsapp:
    found.whatsapp && senders.whatsappPhoneNumberId
      ? { ...found.whatsapp, phoneNumberId: senders.whatsappPhoneNumberId }
      : found.whatsapp,
  sms: found.sms && senders.smsFrom ? { ...found.sms, from: senders.smsFrom } : found.sms,
});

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

const logger = (db: Database, tenantId: string, appointmentId: string, template: string) => ({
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
