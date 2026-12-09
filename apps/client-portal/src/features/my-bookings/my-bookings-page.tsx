import { Link } from 'react-router';
import { CalendarDays, UserRound } from 'lucide-react';
import { Button, EmptyState, PageHeader } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { useCustomerSession } from '../../lib/customer-session';
import { BookingsExplorer } from '../dashboard/bookings-explorer';
import { ClientDashboard, useClientBookings } from '../dashboard/client-dashboard';

/**
 * Signed in: the client's dashboard. Otherwise the bookings made or opened on this device,
 * with the same search and filters, and a nudge to sign in to see them on any phone.
 */
export const MyBookingsPage = () => {
  const { tenant } = useTenant();
  const account = useCustomerSession(tenant.slug);
  return account ? <ClientDashboard session={account} /> : <GuestBookings />;
};

const GuestBookings = () => {
  const { tenant } = useTenant();
  const { bookings, loading, hasDeviceBookings } = useClientBookings(false);

  if (!hasDeviceBookings) {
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

  return (
    <>
      <PageHeader title="My bookings" subtitle={`Your visits at ${tenant.name}, on this device`} />
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-ink">
        <UserRound className="size-4 shrink-0 text-brand-ink" />
        <p className="min-w-0 flex-1">
          Sign in or create an account to get your full dashboard, reminders and visit history on
          any phone.
        </p>
        <Link to="/account?mode=signup">
          <Button size="sm">Create account</Button>
        </Link>
      </div>
      <BookingsExplorer bookings={bookings} loading={loading} />
    </>
  );
};
