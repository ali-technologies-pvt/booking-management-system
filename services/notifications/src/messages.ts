import type { Country } from '@platform/contracts';

/** Everything a message needs about one booking, already loaded from the database. */
export interface BookingDetails {
  businessName: string;
  country: Country;
  timeZone: string;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  serviceName: string;
  staffName: string;
  startsAt: number;
  /** The client's private link to cancel or move this booking, when known. */
  manageUrl?: string | null;
  /** Forms still to fill in for this visit; the link opens them. */
  formsDue?: number;
  formsUrl?: string | null;
}

export type MessageKind =
  'confirmation' | 'reminder_24h' | 'reminder_2h' | 'rescheduled' | 'cancellation';

/** Date formats people expect in each country: "Tue, Dec 1, 11:00 AM" vs "Tue 1 Dec, 11:00". */
const localeByCountry: Record<Country, string> = { US: 'en-US', GB: 'en-GB', PK: 'en-GB' };

export const formatWhen = (
  details: Pick<BookingDetails, 'country' | 'timeZone' | 'startsAt'>,
): string =>
  new Intl.DateTimeFormat(localeByCountry[details.country], {
    timeZone: details.timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: details.country !== 'GB',
  }).format(new Date(details.startsAt));

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** Plain-text body used for SMS and email. Short, warm, and says exactly what happens next. */
export const textMessage = (kind: MessageKind, d: BookingDetails): string => {
  const when = formatWhen(d);
  const hi = `Hi ${firstName(d.clientName)},`;
  // One link is enough: the forms page is the booking page, where it can also be changed.
  const change =
    d.formsDue && d.formsUrl
      ? ` Please fill in your ${d.formsDue === 1 ? 'form' : `${d.formsDue} forms`} before your visit: ${d.formsUrl}`
      : d.manageUrl
        ? ` Need to change it? ${d.manageUrl}`
        : '';
  switch (kind) {
    case 'confirmation':
      return `${hi} you're booked for ${d.serviceName} with ${d.staffName} at ${d.businessName} on ${when}. See you then!${change}`;
    case 'reminder_24h':
      return `${hi} a reminder that your ${d.serviceName} at ${d.businessName} is tomorrow, ${when}.${change || ' Need to change it? Just reply to this message.'}`;
    case 'rescheduled':
      return `${hi} your ${d.serviceName} with ${d.staffName} at ${d.businessName} has moved to ${when}. See you then!${change}`;
    case 'reminder_2h':
      return `${hi} see you soon! Your ${d.serviceName} with ${d.staffName} at ${d.businessName} starts at ${when}.`;
    case 'cancellation':
      return `${hi} your ${d.serviceName} at ${d.businessName} on ${when} has been cancelled. We'd love to see you another time.`;
  }
};

/** Parameters for the approved WhatsApp templates, in the documented order. */
export const whatsappParameters = (d: BookingDetails): string[] => [
  firstName(d.clientName),
  d.serviceName,
  d.staffName,
  formatWhen(d),
  d.businessName,
];
