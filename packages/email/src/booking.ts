import { calendarFile } from './ics';
import {
  brandColor,
  button,
  dateBlock,
  detailRows,
  emailDocument,
  esc,
  hero,
  palette,
  paragraph,
  safeUrl,
  section,
  small,
  type Brand,
} from './layout';
import type { EmailAttachment } from './resend';

export type Country = 'US' | 'GB' | 'PK';
export type BookingEmailKind =
  'confirmation' | 'reminder_24h' | 'reminder_2h' | 'rescheduled' | 'cancellation';

export interface BookingEmailData {
  kind: BookingEmailKind;
  brand: Brand;
  country: Country;
  timeZone: string;
  clientName: string;
  serviceName: string;
  staffName: string;
  startsAt: number;
  endsAt: number;
  appointmentId: string;
  address?: string | null;
  phone?: string | null;
  /** The client's private page to change or cancel. */
  manageUrl?: string | null;
  /** The business's booking page, for "Book again" after a cancellation. */
  bookUrl?: string | null;
  directionsUrl?: string | null;
  cancellationHours?: number | null;
  /** Forms the client still has to fill in for this visit, and where. */
  formsDue?: number;
  formsUrl?: string | null;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
  attachments: EmailAttachment[];
}

const locale: Record<Country, string> = { US: 'en-US', GB: 'en-GB', PK: 'en-GB' };

const format = (
  d: Pick<BookingEmailData, 'country' | 'timeZone'>,
  ms: number,
  o: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(locale[d.country], { timeZone: d.timeZone, ...o }).format(new Date(ms));

export const timeText = (d: Pick<BookingEmailData, 'country' | 'timeZone'>, ms: number) =>
  format(d, ms, { hour: 'numeric', minute: '2-digit', hour12: d.country !== 'GB' }).replace(
    /[\s\u202f]*(AM|PM)/i,
    (_, period: string) => `\u00a0${period.toLowerCase()}`,
  );

export const dayText = (d: Pick<BookingEmailData, 'country' | 'timeZone'>, ms: number) =>
  format(d, ms, { weekday: 'long', day: 'numeric', month: 'long' });

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const stamp = (ms: number) =>
  new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

/** "Add to Google Calendar" link. Apple and Outlook use the attached .ics file. */
export const googleCalendarUrl = (d: BookingEmailData) => {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${d.serviceName} at ${d.brand.name}`,
    dates: `${stamp(d.startsAt)}/${stamp(d.endsAt)}`,
    details: `With ${d.staffName}.${d.manageUrl ? ` Change or cancel: ${d.manageUrl}` : ''}`,
    location: d.address ?? d.brand.name,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
};

const copy = (d: BookingEmailData) => {
  const name = firstName(d.clientName);
  const when = `${dayText(d, d.startsAt)} at ${timeText(d, d.startsAt)}`;
  const business = d.brand.name;
  switch (d.kind) {
    case 'confirmation':
      return {
        subject: `You're booked: ${d.serviceName}, ${when}`,
        title: 'You’re booked',
        lead: `Hi ${name}, we’ve saved your visit at ${business}.`,
        preheader: `${d.serviceName} with ${d.staffName}, ${when}.`,
      };
    case 'reminder_24h':
      return {
        subject: `See you tomorrow: ${d.serviceName} at ${timeText(d, d.startsAt)}`,
        title: 'See you tomorrow',
        lead: `Hi ${name}, a quick reminder about your visit at ${business}.`,
        preheader: `${d.serviceName} with ${d.staffName}, ${when}.`,
      };
    case 'reminder_2h':
      return {
        subject: `See you soon: ${d.serviceName} at ${timeText(d, d.startsAt)}`,
        title: 'See you soon',
        lead: `Hi ${name}, your visit at ${business} starts in about 2 hours.`,
        preheader: `${d.serviceName} with ${d.staffName} at ${timeText(d, d.startsAt)}.`,
      };
    case 'rescheduled':
      return {
        subject: `Your booking has moved to ${when}`,
        title: 'Your new time',
        lead: `Hi ${name}, your visit at ${business} has moved. Here are the new details.`,
        preheader: `Now ${when}, with ${d.staffName}.`,
      };
    case 'cancellation':
      return {
        subject: `Booking cancelled: ${d.serviceName}, ${when}`,
        title: 'Your booking is cancelled',
        lead: `Hi ${name}, this visit at ${business} won’t go ahead. We’d love to see you another time.`,
        preheader: `${d.serviceName} on ${when} is cancelled.`,
      };
  }
};

const footer = (d: BookingEmailData) => {
  const contact = [d.address, d.phone].filter(Boolean).map(esc).join('<br>');
  return `${contact ? `${contact}<br>` : ''}Questions? Reply to this email and it goes straight to ${esc(d.brand.name)}.<br>You’re getting this because you booked with ${esc(d.brand.name)}.`;
};

/** The client's email about one booking: confirmed, reminder, moved or cancelled. */
export const bookingEmail = (d: BookingEmailData): RenderedEmail => {
  const color = brandColor(d.brand.color);
  const words = copy(d);
  const cancelled = d.kind === 'cancellation';
  const time = timeText(d, d.startsAt);

  const tile = dateBlock(
    {
      month: format(d, d.startsAt, { month: 'short' }),
      day: format(d, d.startsAt, { day: 'numeric' }),
      weekday: format(d, d.startsAt, { weekday: 'long' }),
      time,
      title: d.serviceName,
      subtitle: `With ${d.staffName}`,
    },
    color,
  );

  const directions = safeUrl(d.directionsUrl);
  const rows = [
    d.address
      ? {
          label: 'Where',
          html: `${esc(d.address)}${directions ? `<br><a href="${directions}" style="color:${color};font-weight:600;text-decoration:none;">Get directions</a>` : ''}`,
        }
      : null,
    { label: 'For', html: esc(d.clientName) },
    {
      label: 'Time',
      html: `${esc(dayText(d, d.startsAt))}<br>${esc(time)} to ${esc(timeText(d, d.endsAt))}`,
    },
  ].filter((row): row is { label: string; html: string } => row !== null);

  const actions = cancelled
    ? button('Book another time', d.bookUrl ?? null, color)
    : [
        button('Add to Google Calendar', googleCalendarUrl(d), color),
        button('Change or cancel', d.manageUrl ?? null, color, false),
      ].join('');

  const policy =
    !cancelled && d.cancellationHours
      ? small(
          `Need to change plans? You can move or cancel online up to ${d.cancellationHours} hours before your visit.`,
        )
      : '';
  const calendarNote =
    d.kind === 'confirmation' || d.kind === 'rescheduled'
      ? small('Using Apple Calendar or Outlook? Open the attached invite to add it.')
      : '';

  const formsBox =
    !cancelled && d.formsDue && d.formsDue > 0 && safeUrl(d.formsUrl)
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate;"><tr><td style="background:${palette.page};border-left:4px solid ${color};border-radius:12px;padding:16px 18px;">${paragraph(
          `<strong>${d.formsDue === 1 ? 'One form' : `${d.formsDue} forms`} to complete before your visit</strong><br>Consent and health questions from ${esc(d.brand.name)}. It takes a few minutes on your phone.`,
          'margin:0 0 12px;',
        )}${button('Complete forms', d.formsUrl ?? null, color)}</td></tr></table>`
      : '';

  const body = [
    hero({ title: words.title, lead: words.lead, inner: tile }, color),
    section(
      [
        formsBox,
        detailRows(rows),
        actions ? `<div style="margin:6px 0 12px;">${actions}</div>` : '',
        calendarNote,
        policy,
      ].join(''),
    ),
  ].join('');

  const text = [
    words.lead,
    '',
    `${d.serviceName} with ${d.staffName}`,
    `${dayText(d, d.startsAt)}, ${time} to ${timeText(d, d.endsAt)}`,
    d.address ? `Where: ${d.address}` : null,
    d.directionsUrl ? `Directions: ${d.directionsUrl}` : null,
    !cancelled && d.formsDue && d.formsUrl
      ? `\nPlease complete ${d.formsDue === 1 ? 'your form' : `your ${d.formsDue} forms`} before your visit: ${d.formsUrl}`
      : null,
    '',
    cancelled
      ? d.bookUrl
        ? `Book another time: ${d.bookUrl}`
        : null
      : d.manageUrl
        ? `Change or cancel: ${d.manageUrl}`
        : null,
    '',
    `Questions? Just reply to this email. ${d.brand.name}`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  const attachments: EmailAttachment[] =
    d.kind === 'confirmation' || d.kind === 'rescheduled' || cancelled
      ? [
          {
            filename: 'booking.ics',
            contentType: 'text/calendar',
            content: calendarFile({
              uid: `${d.appointmentId}@booking`,
              title: `${d.serviceName} at ${d.brand.name}`,
              description: `With ${d.staffName}.${d.manageUrl ? ` Change or cancel: ${d.manageUrl}` : ''}`,
              location: d.address ?? '',
              url: d.manageUrl ?? d.bookUrl ?? '',
              startsAt: d.startsAt,
              endsAt: d.endsAt,
              cancelled,
            }),
          },
        ]
      : [];

  return {
    subject: words.subject,
    html: emailDocument({ brand: d.brand, preheader: words.preheader, body, footer: footer(d) }),
    text,
    attachments,
  };
};

/** Account emails for a client: confirm the address, or reset the password. */
export const accountEmail = (opts: {
  purpose: 'verify' | 'reset';
  brand: Brand;
  name: string;
  link: string;
}): RenderedEmail => {
  const color = brandColor(opts.brand.color);
  const verify = opts.purpose === 'verify';
  const subject = verify
    ? `Confirm your email for ${opts.brand.name}`
    : `Reset your ${opts.brand.name} password`;
  const lead = verify
    ? `Hi ${firstName(opts.name)}, one tap and your account is ready.`
    : `Hi ${firstName(opts.name)}, choose a new password below.`;
  const body = [
    hero({ title: verify ? 'Confirm your email' : 'Reset your password', lead }, color),
    section(
      [
        paragraph(
          verify
            ? `Thanks for making an account with ${esc(opts.brand.name)}. Confirm your email so you can see your visits and book faster next time.`
            : 'Someone asked to reset the password for your account. If that was you, choose a new one here.',
        ),
        `<div style="margin:6px 0 14px;">${button(verify ? 'Confirm my email' : 'Choose a new password', opts.link, color)}</div>`,
        small(
          verify
            ? 'This link works for 3 days.'
            : 'This link works for 1 hour. If this was not you, you can ignore this email and nothing will change.',
        ),
        small(
          `Button not working? Copy this link into your browser:<br><span style="word-break:break-all;">${esc(opts.link)}</span>`,
        ),
      ].join(''),
    ),
  ].join('');
  const text = [
    lead,
    '',
    verify ? 'Confirm your email address:' : 'Choose a new password:',
    opts.link,
    '',
    verify
      ? 'The link works for 3 days.'
      : 'The link works for 1 hour. If this was not you, you can ignore this email.',
  ].join('\n');
  return {
    subject,
    html: emailDocument({
      brand: opts.brand,
      preheader: lead,
      body,
      footer: `Sent by ${esc(opts.brand.name)} because this address was used for an account.`,
    }),
    text,
    attachments: [],
  };
};

/** Tells the business a client booked or cancelled online. */
export const teamBookingEmail = (opts: {
  event: 'booked' | 'cancelled';
  brand: Brand;
  country: Country;
  timeZone: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  serviceName: string;
  staffName: string;
  startsAt: number;
  endsAt: number;
  calendarUrl?: string | null;
}): RenderedEmail => {
  const color = brandColor(opts.brand.color);
  const booked = opts.event === 'booked';
  const when = `${dayText(opts, opts.startsAt)}, ${timeText(opts, opts.startsAt)}`;
  const subject = booked
    ? `New booking: ${opts.clientName}, ${when}`
    : `Cancelled: ${opts.clientName}, ${when}`;
  const body = [
    hero(
      {
        title: booked ? 'New online booking' : 'A client cancelled',
        lead: booked
          ? `${opts.clientName} booked ${opts.serviceName} with ${opts.staffName}.`
          : `${opts.clientName} cancelled ${opts.serviceName} with ${opts.staffName}. The time is free again.`,
        tone: booked ? 'brand' : 'navy',
      },
      color,
    ),
    section(
      [
        detailRows([
          {
            label: 'When',
            html: `${esc(dayText(opts, opts.startsAt))}<br>${esc(timeText(opts, opts.startsAt))} to ${esc(timeText(opts, opts.endsAt))}`,
          },
          { label: 'Treatment', html: esc(opts.serviceName) },
          { label: 'With', html: esc(opts.staffName) },
          {
            label: 'Client',
            html: `${esc(opts.clientName)}<br><a href="tel:${esc(opts.clientPhone)}" style="color:${color};text-decoration:none;">${esc(opts.clientPhone)}</a>${opts.clientEmail ? `<br>${esc(opts.clientEmail)}` : ''}`,
          },
        ]),
        `<div style="margin:6px 0 12px;">${button('Open calendar', opts.calendarUrl ?? null, color)}</div>`,
      ].join(''),
    ),
  ].join('');
  const text = [
    booked ? 'New online booking' : 'A client cancelled',
    '',
    `${opts.clientName}, ${opts.clientPhone}`,
    `${opts.serviceName} with ${opts.staffName}`,
    when,
    opts.calendarUrl ? `\nOpen calendar: ${opts.calendarUrl}` : '',
  ].join('\n');
  return {
    subject,
    html: emailDocument({
      brand: opts.brand,
      preheader: `${opts.serviceName} with ${opts.staffName}, ${when}`,
      body,
      footer: `You get these because new-booking emails are on in Settings for ${esc(opts.brand.name)}.`,
    }),
    text,
    attachments: [],
  };
};
