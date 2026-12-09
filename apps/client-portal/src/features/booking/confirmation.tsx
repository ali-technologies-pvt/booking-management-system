import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCog,
  Check,
  ChevronRight,
  FileSignature,
  MapPin,
  Smartphone,
  UserRound,
} from 'lucide-react';
import { branchAddressLine, branchMapLink } from '@platform/contracts';
import { formatMoney, formatTime, type BookingConfirmation } from '@platform/sdk';
import { Button, InstallAppButton, useInstallApp } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { useCustomerSession } from '../../lib/customer-session';
import { AddToCalendar } from './add-to-calendar';
import { Steps } from './steps';
import { manageLink } from '../../lib/saved-bookings';

const part = (iso: string, timeZone: string, locale: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(new Date(iso));

/** The thank-you screen. With several treatments in one visit, the first leads and the rest follow. */
export const Confirmation = ({
  bookings,
}: {
  bookings: [BookingConfirmation, ...BookingConfirmation[]];
}) => {
  const [booking] = bookings;
  const lastOne = bookings[bookings.length - 1] ?? booking;
  const total = bookings.reduce((sum, b) => sum + b.priceMinor, 0);
  const { api, tenant, branches } = useTenant();
  const signedIn = useCustomerSession(tenant.slug) !== null;
  const install = useInstallApp();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const zone = tenant.timezone;

  // With several locations, point to the one this visit is at.
  const at = branches.length > 1 ? branches.find((b) => b.id === booking.branch?.id) : undefined;
  const address = at ? branchAddressLine(at) : (profile.data?.profile.address ?? '');
  const directions = at
    ? branchMapLink(at)
    : (profile.data?.profile.mapUrl ??
      (address
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${tenant.name}, ${address}`)}`
        : null));
  const treatment = `${booking.service.name}${booking.service.packageName ? `, ${booking.service.packageName}` : ''}`;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 py-6 animate-rise">
      <div className="flex justify-center">
        <Steps current={3} />
      </div>

      <div className="overflow-hidden rounded-[var(--radius-panel)] bg-panel text-ink shadow-[var(--shadow-pop)]">
        <div className="flex items-center gap-3 px-6 pt-6">
          <span className="grid size-10 place-items-center rounded-full bg-good text-white animate-pop">
            <Check className="size-5" strokeWidth={3} />
          </span>
          <div>
            <h1 className="font-display text-xl font-semibold">You’re booked</h1>
            <p className="text-sm text-ink-muted">
              Details are on their way to your phone and email.
            </p>
          </div>
        </div>
        <div className="mt-6 flex items-stretch gap-5 px-6 pb-6">
          <div className="flex w-24 shrink-0 flex-col items-center justify-center rounded-2xl bg-surface py-3 text-ink ring-1 ring-line">
            <span className="text-sm font-semibold text-brand">
              {part(booking.startsAt, zone, locale, { month: 'short' })}
            </span>
            <span className="num font-display text-4xl leading-none font-bold">
              {part(booking.startsAt, zone, locale, { day: 'numeric' })}
            </span>
            <span className="mt-1 text-xs font-medium text-ink-muted">
              {part(booking.startsAt, zone, locale, { weekday: 'long' })}
            </span>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-1">
            <p className="num font-display text-3xl font-bold">
              {formatTime(booking.startsAt, zone, tenant.country)}
            </p>
            <p className="line-clamp-2 font-semibold">
              {bookings.length > 1 ? `${bookings.length} treatments` : treatment}
            </p>
            <p className="truncate text-sm text-ink-muted">
              {bookings.length > 1
                ? `Until ${formatTime(lastOne.endsAt, zone, tenant.country)}`
                : `With ${booking.staff.displayName}`}
            </p>
          </div>
        </div>
        {bookings.length > 1 ? (
          <ol className="mx-6 mb-6 flex flex-col divide-y divide-line rounded-2xl bg-surface px-4">
            {bookings.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-3 text-sm">
                <span className="num w-14 shrink-0 font-semibold">
                  {formatTime(b.startsAt, zone, tenant.country)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">
                    {b.service.name}
                    {b.service.packageName ? `, ${b.service.packageName}` : ''}
                  </span>
                  <span className="block truncate text-ink-muted">With {b.staff.displayName}</span>
                </span>
                <span className="num shrink-0">{formatMoney(b.priceMinor, b.currency)}</span>
              </li>
            ))}
          </ol>
        ) : null}
        <div className="flex items-center justify-between gap-3 border-t border-line/70 bg-surface/60 px-6 py-4 text-sm">
          <span className="text-ink-muted">
            {booking.payment?.paid ? 'Paid online' : 'Pay on the day'}
          </span>
          <span className="num text-lg font-bold">{formatMoney(total, booking.currency)}</span>
        </div>
      </div>

      {(() => {
        // Treatments in one visit share their forms, so the first booking's link covers them.
        const toDo = bookings.reduce((n, b) => Math.max(n, b.forms.required - b.forms.done), 0);
        const first = bookings.find((b) => b.forms.required > b.forms.done) ?? booking;
        return toDo > 0 ? (
          <Link
            to={`${manageLink(first)}#forms`}
            className="flex items-center gap-4 rounded-[var(--radius-card)] bg-brand p-5 text-on-brand shadow-[var(--shadow-lift)] transition hover:bg-brand-strong animate-rise"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent text-on-accent">
              <FileSignature className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {toDo === 1 ? 'One form to complete' : `${toDo} forms to complete`}
              </span>
              <span className="block text-sm opacity-85">
                Consent and health questions, before your visit. Takes a few minutes.
              </span>
            </span>
            <ChevronRight className="size-5" />
          </Link>
        ) : null;
      })()}

      <AddToCalendar booking={booking} />

      <div className="grid gap-2 sm:grid-cols-2">
        {directions ? (
          <a href={directions} target="_blank" rel="noreferrer" className="contents">
            <Button variant="secondary" icon={<MapPin className="size-4" />} className="w-full">
              Get directions
            </Button>
          </a>
        ) : null}
        <Link to={manageLink(booking)} className={directions ? 'contents' : 'sm:col-span-2'}>
          <Button variant="secondary" icon={<CalendarCog className="size-4" />} className="w-full">
            Change or cancel
          </Button>
        </Link>
      </div>
      {address || at ? (
        <p className="-mt-3 text-center text-xs text-ink-faint">
          {at ? <strong className="font-semibold text-ink-muted">{at.name}</strong> : null}
          {at && address ? ', ' : null}
          {address}
        </p>
      ) : null}

      {install.available ? (
        <div className="flex items-center gap-4 rounded-[var(--radius-card)] bg-surface p-5 ring-1 ring-line">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand text-on-brand">
            <Smartphone className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">Get the {tenant.name} app</p>
            <p className="text-sm text-ink-muted">
              Rebook in two taps, right from your home screen.
            </p>
          </div>
          <InstallAppButton label="Install" />
        </div>
      ) : null}

      {!signedIn ? (
        <Link
          to="/account?mode=signup"
          className="flex items-center gap-4 rounded-[var(--radius-card)] bg-brand-soft p-5 text-left ring-1 ring-brand/30 transition hover:ring-brand"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-accent text-on-accent">
            <UserRound className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">Create a free account</span>
            <span className="block text-sm text-ink-muted">
              Book faster next time and see all your visits in one place.
            </span>
          </span>
          <ChevronRight className="size-5 text-brand" />
        </Link>
      ) : null}

      <Link to="/" className="text-center text-sm font-semibold text-brand hover:underline">
        Book something else
      </Link>
    </div>
  );
};
