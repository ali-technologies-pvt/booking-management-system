import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CalendarDays, ChevronRight, RotateCcw, SearchX } from 'lucide-react';
import type { AppointmentStatus, ClientBooking } from '@platform/contracts';
import {
  applyBookingFilters,
  countByWhen,
  defaultBookingFilters,
  filtersFromParams,
  filtersToParams,
  formatMoney,
  formatTime,
  isUpcoming,
  paidPrice,
  type BookingFilters,
} from '@platform/sdk';
import { BookingFilterBar, Button, Card, EmptyState, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { manageLink } from '../../lib/saved-bookings';
import { StatusBadge } from '../my-bookings/booking-summary';

/** The client's words for each status, in the order they are offered as filters. */
export const clientStatuses: { value: AppointmentStatus; label: string }[] = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'pending_payment', label: 'Awaiting payment' },
  { value: 'checked_in', label: 'Checked in' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'Missed' },
];

/** Filters kept in the address bar, so Back, refresh and shared links keep them. */
const useFilters = () => {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const setFilters = (next: BookingFilters) =>
    setParams(filtersToParams(next), { replace: true, preventScrollReset: true });
  return [filters, setFilters] as const;
};

const unique = <T extends { id: string }>(items: T[]) => [
  ...new Map(items.map((i) => [i.id, i])).values(),
];

/**
 * Every visit with search, tabs and filters, grouped by month. Treatment and staff choices
 * come from the client's own visits, so every option leads somewhere.
 */
export const BookingsExplorer = ({
  bookings,
  loading,
}: {
  bookings: ClientBooking[];
  loading: boolean;
}) => {
  const { tenant } = useTenant();
  const [filters, setFilters] = useFilters();
  const [now] = useState(() => new Date());

  const services = useMemo(
    () =>
      unique(bookings.map((b) => ({ id: b.service.id, name: b.service.name }))).sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [bookings],
  );
  const staff = useMemo(
    () =>
      unique(bookings.map((b) => ({ id: b.staff.id, name: b.staff.displayName }))).sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    [bookings],
  );
  const counts = useMemo(() => countByWhen(bookings, now.getTime()), [bookings, now]);
  const shown = useMemo(
    () => applyBookingFilters(bookings, filters, { timeZone: tenant.timezone, now }),
    [bookings, filters, tenant.timezone, now],
  );

  // Month headings in the business's own calendar.
  const monthOf = (iso: string) =>
    new Intl.DateTimeFormat(tenant.country === 'US' ? 'en-US' : 'en-GB', {
      timeZone: tenant.timezone,
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  const groups: { month: string; items: ClientBooking[] }[] = [];
  const byPrice = filters.sort === 'priceHigh' || filters.sort === 'priceLow';
  for (const booking of shown) {
    const month = byPrice ? 'All results' : monthOf(booking.startsAt);
    const last = groups.at(-1);
    if (last?.month === month) last.items.push(booking);
    else groups.push({ month, items: [booking] });
  }

  return (
    <section id="visits" className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-[1.6rem] font-bold text-ink">Your bookings</h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            {loading
              ? 'Loading your visits'
              : `Showing ${shown.length} of ${bookings.length} ${bookings.length === 1 ? 'visit' : 'visits'}`}
          </p>
        </div>
      </div>

      <BookingFilterBar
        filters={filters}
        onChange={setFilters}
        counts={counts}
        resultCount={shown.length}
        services={services}
        staff={staff}
        statuses={clientStatuses}
        currency={tenant.currency}
        country={tenant.country}
        searchPlaceholder="Search treatment or staff"
        showPayment={tenant.onlinePayments}
      />

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : shown.length === 0 ? (
        <Card>
          {bookings.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="size-5" />}
              title="No visits yet"
              body="Your bookings will show up here, upcoming and past."
              action={
                <Link to="/">
                  <Button>Book a visit</Button>
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={<SearchX className="size-5" />}
              title="No bookings match"
              body="Try another word or remove a filter."
              action={
                <Button
                  variant="secondary"
                  onClick={() => setFilters({ ...defaultBookingFilters })}
                >
                  Clear filters
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <div key={group.month} className="flex flex-col gap-2">
              <h3 className="px-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">
                {group.month}
              </h3>
              <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-surface ring-1 ring-line">
                {group.items.map((booking, i) => (
                  <VisitRow key={booking.id} booking={booking} now={now} index={i} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

/** One visit: a date tile, what and with whom, price and status, then manage or book again. */
const VisitRow = ({
  booking,
  now,
  index,
}: {
  booking: ClientBooking;
  now: Date;
  index: number;
}) => {
  const { tenant } = useTenant();
  const upcoming = isUpcoming(booking, now.getTime());
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: tenant.timezone, ...options }).format(
      new Date(booking.startsAt),
    );
  return (
    <li
      className="flex animate-rise items-center gap-3 px-3 py-3.5 transition hover:bg-canvas sm:gap-4 sm:px-5"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    >
      <Link to={manageLink(booking)} className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
        <span
          className={`flex w-14 shrink-0 flex-col items-center rounded-xl py-2 leading-none ${
            upcoming ? 'bg-brand-soft text-brand-ink' : 'bg-canvas text-ink-faint'
          }`}
        >
          <span className="text-[11px] font-semibold uppercase">{part({ month: 'short' })}</span>
          <span className="num mt-1 text-2xl font-bold text-ink">{part({ day: 'numeric' })}</span>
          <span className="mt-1 text-[11px] font-medium">{part({ weekday: 'short' })}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">
            {booking.service.name}
            {booking.service.packageName ? (
              <span className="font-medium text-ink-muted">, {booking.service.packageName}</span>
            ) : null}
          </span>
          <span className="mt-0.5 block truncate text-sm text-ink-muted">
            {formatTime(booking.startsAt, tenant.timezone, tenant.country)} with{' '}
            {booking.staff.displayName}
          </span>
          <span className="mt-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge status={booking.status} />
            <span className="num text-sm font-semibold text-ink">
              {formatMoney(paidPrice(booking), booking.currency)}
            </span>
          </span>
        </span>
      </Link>
      {upcoming ? (
        <Link
          to={manageLink(booking)}
          aria-label="Manage this booking"
          className="hidden h-10 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-brand-ink transition hover:bg-brand-soft sm:flex"
        >
          Manage <ChevronRight className="size-4" />
        </Link>
      ) : (
        <Link to={`/book/${booking.service.id}`} className="shrink-0">
          <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />}>
            <span className="hidden sm:inline">Book again</span>
            <span className="sm:hidden">Again</span>
          </Button>
        </Link>
      )}
    </li>
  );
};
