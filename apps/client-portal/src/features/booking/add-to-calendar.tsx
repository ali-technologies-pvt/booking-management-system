import { useQuery } from '@tanstack/react-query';
import { useHref } from 'react-router';
import { CalendarPlus } from 'lucide-react';
import type { ClientBooking } from '@platform/contracts';
import { useTenant } from '../../app/tenant-context';
import { manageLink } from '../../lib/saved-bookings';

/** 2026-12-01T05:00:00.000Z becomes 20261201T050000Z, the UTC form calendars expect. */
const utcStamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * Add the visit to Google, Apple (iPhone, Mac) or Outlook calendar. Apple and other apps get a
 * real .ics file from the API, which phones open straight in their calendar app.
 */
export const AddToCalendar = ({
  booking,
}: {
  booking: Pick<ClientBooking, 'id' | 'linkKey' | 'startsAt' | 'endsAt' | 'service' | 'staff'>;
}) => {
  const { api, tenant } = useTenant();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const manageHref = useHref(manageLink(booking));

  const address = profile.data?.profile.address ?? '';
  const treatment = `${booking.service.name}${booking.service.packageName ? `, ${booking.service.packageName}` : ''}`;
  const title = `${booking.service.name} at ${tenant.name}`;
  const location = address ? `${tenant.name}, ${address}` : tenant.name;
  const details = `${treatment} with ${booking.staff.displayName}.\nChange or cancel: ${window.location.origin}${manageHref}`;

  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${utcStamp(booking.startsAt)}/${utcStamp(booking.endsAt)}`,
    details,
    location,
    ctz: tenant.timezone,
  }).toString()}`;
  const outlook = `https://outlook.live.com/calendar/0/action/compose?${new URLSearchParams({
    rru: 'addevent',
    subject: title,
    startdt: booking.startsAt,
    enddt: booking.endsAt,
    body: details,
    location,
  }).toString()}`;
  const ics = api.calendarUrl(booking.id, booking.linkKey);

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold text-ink">Add to your calendar</h2>
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'Google', href: google, newTab: true },
          { label: 'Apple', href: ics, newTab: false },
          { label: 'Outlook', href: outlook, newTab: true },
        ].map((option) => (
          <a
            key={option.label}
            href={option.href}
            {...(option.newTab ? { target: '_blank', rel: 'noreferrer' } : {})}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-surface text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-brand-soft hover:ring-brand"
          >
            <CalendarPlus className="size-4 text-brand" />
            {option.label}
          </a>
        ))}
      </div>
      <p className="text-xs text-ink-faint">
        Apple also works for Samsung, Outlook on desktop and most other calendar apps.
      </p>
    </section>
  );
};
