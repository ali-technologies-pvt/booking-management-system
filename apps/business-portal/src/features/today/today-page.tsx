import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CalendarCheck2, Coins, Link2, UserCheck } from 'lucide-react';
import { formatMoney, formatTime, greeting, todayIn } from '@platform/sdk';
import { Button, Card, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { bookingLink } from '../../lib/config';
import { useNow } from '../../lib/use-now';
import { AppointmentRow } from './appointment-row';
import { dayRange } from './day-range';

const Stat = ({
  icon,
  label,
  value,
  note,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  note: string;
}) => (
  <Card className="flex flex-col gap-3 p-5 animate-rise">
    <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand-ink">
      {icon}
    </span>
    <div>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="text-2xl font-bold tracking-tight text-ink">{value}</p>
      <p className="text-xs text-ink-faint">{note}</p>
    </div>
  </Card>
);

/**
 * The first screen staff see: a greeting, how the day looks in plain words, and the list
 * of today's clients with one-tap check-in.
 */
export const TodayPage = () => {
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const today = todayIn(business.timezone);
  const range = dayRange(today, business.timezone);
  const appointments = useQuery({
    queryKey: ['appointments', range.from],
    queryFn: () => api.appointments(range.from, range.to),
    refetchInterval: 60_000,
  });

  const now = useNow();
  const firstName = session.user.name.split(' ')[0];
  const list = appointments.data ?? [];
  const active = list.filter((a) => a.status !== 'cancelled' && a.status !== 'no_show');
  const nextUp = active.find((a) => Date.parse(a.endsAt) > now && a.status !== 'completed');
  const expected = active.reduce((sum, a) => sum + a.priceMinor, 0);
  const arrived = list.filter((a) => a.status === 'checked_in' || a.status === 'completed').length;

  const summary =
    active.length === 0
      ? 'Your calendar is clear today.'
      : `${active.length} ${active.length === 1 ? 'client is' : 'clients are'} coming in today${
          nextUp
            ? `. Next up: ${nextUp.client.name} at ${formatTime(nextUp.startsAt, business.timezone, business.country)}`
            : ''
        }.`;

  return (
    <>
      <PageHeader title={`${greeting(business.timezone)}, ${firstName}`} subtitle={summary} />

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat
          icon={<CalendarCheck2 className="size-5" />}
          label="Bookings today"
          value={String(active.length)}
          note={`${list.length - active.length} cancelled or no-show`}
        />
        <Stat
          icon={<UserCheck className="size-5" />}
          label="Arrived"
          value={`${arrived} of ${active.length}`}
          note="Checked in or completed"
        />
        <Stat
          icon={<Coins className="size-5" />}
          label="Expected revenue"
          value={formatMoney(expected, business.currency)}
          note="From today’s active bookings"
        />
      </div>

      <Card className="p-2 sm:p-4">
        <div className="flex items-center justify-between px-3 py-2">
          <h2 className="font-semibold text-ink">Today’s schedule</h2>
          <Link to="/calendar">
            <Button size="sm" variant="secondary">
              Open calendar
            </Button>
          </Link>
        </div>
        {appointments.isPending ? (
          <div className="flex flex-col gap-2 p-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={<Link2 />}
            title="No bookings yet today"
            body="Share your booking link on WhatsApp or Instagram and new bookings will appear here instantly."
            action={
              <Button
                variant="secondary"
                onClick={() => void navigator.clipboard?.writeText(bookingLink(business.slug))}
              >
                Copy booking link
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-1">
            {list.map((appointment) => (
              <AppointmentRow
                key={appointment.id}
                appointment={appointment}
                highlight={appointment.id === nextUp?.id}
              />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
};
