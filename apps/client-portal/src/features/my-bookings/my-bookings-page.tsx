import { useEffect, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { ApiRequestError, formatDay, formatTime } from '@platform/sdk';
import { Button, Card, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { useCustomerSession } from '../../lib/customer-session';
import { forgetBooking, loadSavedBookings, manageLink } from '../../lib/saved-bookings';
import { StatusBadge } from './booking-summary';

/** Bookings made or opened on this device, upcoming first. No account needed. */
export const MyBookingsPage = () => {
  const { api, tenant } = useTenant();
  const [saved] = useState(() => loadSavedBookings(tenant.slug));
  const [nowMs] = useState(() => Date.now());
  const results = useQueries({
    queries: saved.map((b) => ({
      queryKey: ['my-booking', b.id],
      queryFn: () => api.myBooking(b.id, b.key),
      retry: (count: number, error: Error) =>
        !(error instanceof ApiRequestError && error.status === 404) && count < 1,
    })),
  });

  // A booking the business removed, or a link that no longer works, drops off the list.
  useEffect(() => {
    results.forEach((r, i) => {
      const entry = saved[i];
      if (entry && r.error instanceof ApiRequestError && r.error.status === 404) {
        forgetBooking(tenant.slug, entry.id);
      }
    });
  }, [results, saved, tenant.slug]);

  const account = useCustomerSession(tenant.slug);
  const accountBookings = useQuery({
    queryKey: ['account', 'bookings'],
    queryFn: api.accountBookings,
    enabled: account !== null,
  });
  const loading =
    results.some((r) => r.isPending) || (account !== null && accountBookings.isPending);
  // Bookings on this device and in the account, each once.
  const bookings = [
    ...new Map(
      [...results.flatMap((r) => (r.data ? [r.data] : [])), ...(accountBookings.data ?? [])].map(
        (b) => [b.id, b],
      ),
    ).values(),
  ];
  const upcoming = bookings
    .filter((b) => Date.parse(b.endsAt) > nowMs && b.status !== 'cancelled')
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const past = bookings
    .filter((b) => !upcoming.includes(b))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  if (saved.length === 0 && !account) {
    return (
      <EmptyState
        icon={<CalendarDays className="size-5" />}
        title="No bookings on this device yet"
        body="Bookings you make here show up on this page. Sign in to see your visits on any phone."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/">
              <Button>Book a visit</Button>
            </Link>
            <Link to="/account">
              <Button variant="secondary">Sign in</Button>
            </Link>
          </div>
        }
      />
    );
  }

  const list = (title: string, items: typeof bookings) =>
    items.length === 0 ? null : (
      <section className="mb-6">
        <h2 className="mb-2 text-sm font-semibold text-ink-muted">{title}</h2>
        <Card className="divide-y divide-line overflow-hidden">
          {items.map((booking) => (
            <Link
              key={booking.id}
              to={manageLink(booking)}
              className="flex items-center gap-3 px-4 py-4 transition hover:bg-surface-muted"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{booking.service.name}</p>
                <p className="text-sm text-ink-muted">
                  {formatDay(booking.startsAt, tenant.timezone, tenant.country)},{' '}
                  {formatTime(booking.startsAt, tenant.timezone, tenant.country)} with{' '}
                  {booking.staff.displayName}
                </p>
              </div>
              <StatusBadge status={booking.status} />
              <ChevronRight className="size-4 shrink-0 text-ink-faint" />
            </Link>
          ))}
        </Card>
      </section>
    );

  return (
    <>
      <PageHeader title="My bookings" subtitle={`Your visits at ${tenant.name}`} />
      {loading ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          {upcoming.length === 0 ? (
            <Card className="mb-6 p-5 text-center">
              <p className="text-ink-muted">Nothing coming up.</p>
              <Link to="/" className="mt-2 inline-block font-medium text-brand-ink">
                Book a visit
              </Link>
            </Card>
          ) : (
            list('Coming up', upcoming)
          )}
          {list('Past and cancelled', past)}
        </>
      )}
    </>
  );
};
