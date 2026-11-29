import { Link } from 'react-router';
import { CalendarCog, CalendarPlus, Check } from 'lucide-react';
import { formatDay, formatMoney, formatTime, type BookingConfirmation } from '@platform/sdk';
import { Button, Card } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { Steps } from './steps';
import { manageLink } from '../../lib/saved-bookings';

const icsDate = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Builds an .ics file so the visit lands in the client's own calendar. */
const calendarFile = (booking: BookingConfirmation, businessName: string): string => {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//booking-platform//EN',
    'BEGIN:VEVENT',
    `UID:${booking.id}@booking-platform`,
    `DTSTAMP:${icsDate(new Date().toISOString())}`,
    `DTSTART:${icsDate(booking.startsAt)}`,
    `DTEND:${icsDate(booking.endsAt)}`,
    `SUMMARY:${booking.service.name} at ${businessName}`,
    `DESCRIPTION:With ${booking.staff.displayName}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`;
};

export const Confirmation = ({ booking }: { booking: BookingConfirmation }) => {
  const { tenant } = useTenant();
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-6 py-6 text-center animate-rise">
      <Steps current={3} />
      <span className="grid size-20 place-items-center rounded-full bg-good text-white shadow-[var(--shadow-lift)] animate-pop">
        <Check className="size-10" strokeWidth={3} />
      </span>
      <div>
        <h1 className="text-2xl font-bold text-ink">You’re booked!</h1>
        <p className="mt-1 text-ink-muted">
          We’ve sent the details to your phone and email. You can change or cancel it any time from
          My bookings.
        </p>
      </div>
      <Card className="w-full max-w-md p-6 text-left">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
          <dt className="text-ink-muted">Treatment</dt>
          <dd className="font-semibold text-ink">{booking.service.name}</dd>
          <dt className="text-ink-muted">With</dt>
          <dd className="font-semibold text-ink">{booking.staff.displayName}</dd>
          <dt className="text-ink-muted">When</dt>
          <dd className="font-semibold text-ink">
            {formatDay(booking.startsAt, tenant.timezone, tenant.country)},{' '}
            {formatTime(booking.startsAt, tenant.timezone, tenant.country)}
          </dd>
          <dt className="text-ink-muted">Price</dt>
          <dd className="font-semibold text-ink">
            {formatMoney(booking.priceMinor, booking.currency)}, paid at the clinic
          </dd>
        </dl>
      </Card>
      <div className="flex flex-wrap justify-center gap-3">
        <a href={calendarFile(booking, tenant.name)} download="appointment.ics">
          <Button variant="secondary" icon={<CalendarPlus className="size-4" />}>
            Add to calendar
          </Button>
        </a>
        <Link to={manageLink(booking)}>
          <Button variant="secondary" icon={<CalendarCog className="size-4" />}>
            Manage booking
          </Button>
        </Link>
        <Link to="/">
          <Button variant="ghost">Book something else</Button>
        </Link>
      </div>
    </div>
  );
};
