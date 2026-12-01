import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  AlarmClock,
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  CalendarClock,
  CreditCard,
  Heart,
  KeyRound,
  LogOut,
  MailCheck,
  MapPin,
  Navigation,
  Plus,
  RotateCcw,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { ClientBooking, CustomerSession } from '@platform/contracts';
import {
  ApiRequestError,
  formatDay,
  formatMoney,
  formatTime,
  isUpcoming,
  paidPrice,
} from '@platform/sdk';
import { BarChart, Button, Card, CountUp, Panel, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { saveCustomerSession } from '../../lib/customer-session';
import { forgetBooking, loadSavedBookings, manageLink } from '../../lib/saved-bookings';
import { mapLink } from '../catalog/profile-links';
import { StatusBadge } from '../my-bookings/booking-summary';
import { BookingsExplorer } from './bookings-explorer';
import { ProfileCard } from './profile-card';

/**
 * Every booking this client can see: the ones in their account plus any made or opened on this
 * device (from before they signed up, or as a guest), each once.
 */
export const useClientBookings = (signedIn: boolean) => {
  const { api, tenant } = useTenant();
  const [saved] = useState(() => loadSavedBookings(tenant.slug));
  const device = useQueries({
    queries: saved.map((b) => ({
      queryKey: ['my-booking', b.id],
      queryFn: () => api.myBooking(b.id, b.key),
      retry: (count: number, error: Error) =>
        !(error instanceof ApiRequestError && error.status === 404) && count < 1,
    })),
  });
  const account = useQuery({
    queryKey: ['account', 'bookings'],
    queryFn: api.accountBookings,
    enabled: signedIn,
  });

  // A booking the business removed, or a link that no longer works, drops off the list.
  useEffect(() => {
    device.forEach((r, i) => {
      const entry = saved[i];
      if (entry && r.error instanceof ApiRequestError && r.error.status === 404) {
        forgetBooking(tenant.slug, entry.id);
      }
    });
  }, [device, saved, tenant.slug]);

  const bookings = [
    ...new Map(
      [...device.flatMap((r) => (r.data ? [r.data] : [])), ...(account.data ?? [])].map(
        (b) => [b.id, b] as const,
      ),
    ).values(),
  ];
  return {
    bookings,
    loading: device.some((r) => r.isPending) || (signedIn && account.isPending),
    hasDeviceBookings: saved.length > 0,
  };
};

const DAY = 86_400_000;

/** The client's home: next visit, what needs doing, history, filters and their details. */
export const ClientDashboard = ({ session }: { session: CustomerSession }) => {
  const { api, tenant } = useTenant();
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['account', 'me'], queryFn: api.account });
  const resend = useMutation({ mutationFn: api.resendVerification });
  const customer = me.data ?? session.customer;
  const { bookings, loading } = useClientBookings(true);
  const [now] = useState(() => new Date());
  const nowMs = now.getTime();

  const upcoming = bookings
    .filter((b) => isUpcoming(b, nowMs))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const done = bookings.filter((b) => b.status === 'completed' || b.status === 'checked_in');
  const spent = done.reduce((sum, b) => sum + paidPrice(b), 0);
  const favourites = topServices(bookings);

  const signOut = () => {
    saveCustomerSession(tenant.slug, null);
    queryClient.removeQueries({ queryKey: ['account'] });
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-brand-ink">Your dashboard at {tenant.name}</p>
          <h1 className="mt-1 text-[2rem] leading-tight font-bold text-ink sm:text-[2.6rem]">
            Hi {customer.name.split(' ')[0]}
          </h1>
        </div>
        <Link to="/">
          <Button size="lg" icon={<Plus className="size-4" />}>
            Book a visit
          </Button>
        </Link>
      </header>

      {!customer.emailVerified ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-ink">
          <MailCheck className="size-4 shrink-0 text-brand-ink" />
          <p className="min-w-0 flex-1">
            Please confirm your email. We sent a link to <strong>{customer.email}</strong>.
          </p>
          <Button
            size="sm"
            variant="secondary"
            loading={resend.isPending}
            disabled={resend.isSuccess}
            onClick={() => resend.mutate()}
          >
            {resend.isSuccess ? 'Sent' : 'Send again'}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {loading ? <Skeleton className="h-52" /> : <NextVisit booking={upcoming[0] ?? null} />}

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat
              icon={<CalendarClock className="size-5" />}
              label="Coming up"
              value={<CountUp value={upcoming.length} />}
              tone="bg-brand text-on-brand"
              iconTone="bg-surface text-brand-ink"
            />
            <Stat
              icon={<CalendarCheck className="size-5" />}
              label="Visits done"
              value={<CountUp value={done.length} />}
            />
            <Stat
              icon={<Wallet className="size-5" />}
              label="Spent with us"
              value={
                <CountUp
                  value={spent}
                  format={(n) => formatMoney(Math.round(n), tenant.currency).replace(/\.00$/, '')}
                />
              }
            />
            <Stat
              icon={<Heart className="size-5" />}
              label="Favourite"
              value={
                <span className="block truncate text-lg">{favourites[0]?.name ?? 'Not yet'}</span>
              }
              tone="bg-accent-soft text-ink"
              iconTone="bg-brand-accent text-on-accent"
            />
          </div>

          <BookingsExplorer bookings={bookings} loading={loading} />
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
          <Reminders bookings={bookings} upcoming={upcoming} now={now} loading={loading} />
          {favourites.length > 0 ? (
            <Panel title="Book again" subtitle="Your favourite treatments">
              <ul className="-mx-2 flex flex-col">
                {favourites.slice(0, 3).map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/book/${s.id}`}
                      className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-muted"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                        <RotateCcw className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{s.name}</span>
                        <span className="text-sm text-ink-muted">
                          {s.count} {s.count === 1 ? 'visit' : 'visits'}
                        </span>
                      </span>
                      <ArrowRight className="size-4 text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-brand" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
          <VisitsChart bookings={bookings} now={now} />
          <ProfileCard
            key={customer.id + customer.phone}
            name={customer.name}
            phone={customer.phone}
            photo={customer.photo}
          />
          <Card className="flex flex-col gap-1 p-2">
            <p className="flex items-center gap-2 px-3 pt-2 pb-1 text-sm text-ink-muted">
              {customer.emailVerified ? <BadgeCheck className="size-4 text-brand" /> : null}
              <span className="truncate">{customer.email}</span>
            </p>
            <Link
              to="/account/forgot"
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-muted"
            >
              <KeyRound className="size-4 text-ink-faint" /> Change password
            </Link>
            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-ink hover:bg-surface-muted"
            >
              <LogOut className="size-4 text-ink-faint" /> Sign out
            </button>
          </Card>
        </aside>
      </div>
    </div>
  );
};

/** Treatments the client has had or booked most, ignoring cancellations. */
const topServices = (bookings: ClientBooking[]) => {
  const counts = new Map<string, { id: string; name: string; count: number; last: number }>();
  for (const b of bookings) {
    if (b.status === 'cancelled' || b.status === 'no_show') continue;
    const entry = counts.get(b.service.id) ?? {
      id: b.service.id,
      name: b.service.name,
      count: 0,
      last: 0,
    };
    entry.count += 1;
    entry.last = Math.max(entry.last, Date.parse(b.startsAt));
    counts.set(b.service.id, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || b.last - a.last);
};

const Stat = ({
  icon,
  label,
  value,
  tone = 'bg-surface text-ink ring-1 ring-line',
  iconTone = 'bg-brand-soft text-brand-ink',
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  tone?: string;
  iconTone?: string;
}) => (
  <div className={`flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] p-4 sm:p-5 ${tone}`}>
    <span className={`grid size-10 place-items-center rounded-xl ${iconTone}`}>{icon}</span>
    <div className="min-w-0">
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="num mt-0.5 text-[1.75rem] leading-tight font-bold">{value}</p>
    </div>
  </div>
);

/** "In 3 days", "Tomorrow", "In 2 hours": how long until a visit, in words. */
const untilText = (iso: string, now: Date, timeZone: string) => {
  const ms = Date.parse(iso) - now.getTime();
  if (ms <= 0) return 'Now';
  const day = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(d);
  const days = Math.round(
    (Date.parse(`${day(new Date(iso))}T00:00:00Z`) - Date.parse(`${day(now)}T00:00:00Z`)) / DAY,
  );
  if (days === 0) {
    const hours = Math.floor(ms / 3_600_000);
    return hours >= 1 ? `Today, in ${hours} ${hours === 1 ? 'hour' : 'hours'}` : 'Within the hour';
  }
  if (days === 1) return 'Tomorrow';
  if (days < 14) return `In ${days} days`;
  return `In ${Math.round(days / 7)} weeks`;
};

/** The next visit, big and light: when, what, with whom, and the three things people do next. */
const NextVisit = ({ booking }: { booking: ClientBooking | null }) => {
  const { api, tenant } = useTenant();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const [now] = useState(() => new Date());
  if (!booking) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-[var(--radius-panel)] bg-panel p-6 sm:flex-row sm:items-center sm:p-8">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-brand-accent text-on-accent">
          <Sparkles className="size-6" />
        </span>
        <div className="flex-1">
          <h2 className="text-2xl font-bold text-ink">Nothing booked right now</h2>
          <p className="mt-1 text-ink-muted">Pick a treatment and a time; it takes a minute.</p>
        </div>
        <Link to="/">
          <Button size="lg">See treatments</Button>
        </Link>
      </div>
    );
  }
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: tenant.timezone, ...options }).format(
      new Date(booking.startsAt),
    );
  const directions = profile.data ? mapLink(profile.data.profile) : null;
  return (
    <section
      aria-label="Your next visit"
      className="overflow-hidden rounded-[var(--radius-panel)] bg-panel animate-rise"
    >
      <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-7">
        <div className="flex w-24 shrink-0 flex-col items-center rounded-2xl bg-brand py-3 leading-none text-on-brand sm:w-28 sm:py-4">
          <span className="text-xs font-semibold uppercase">{part({ month: 'short' })}</span>
          <span className="num mt-1.5 text-5xl font-bold">{part({ day: 'numeric' })}</span>
          <span className="mt-1.5 text-xs font-medium">{part({ weekday: 'long' })}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-brand-accent px-3 py-1 text-xs font-semibold text-on-accent">
              <AlarmClock className="size-3.5" />
              {untilText(booking.startsAt, now, tenant.timezone)}
            </span>
            <StatusBadge status={booking.status} />
          </div>
          <h2 className="mt-3 text-2xl leading-tight font-bold text-ink sm:text-[1.9rem]">
            {booking.service.name}
            {booking.service.packageName ? (
              <span className="text-ink-muted">, {booking.service.packageName}</span>
            ) : null}
          </h2>
          <p className="mt-1.5 text-[15px] text-ink-muted">
            {formatDay(booking.startsAt, tenant.timezone, tenant.country)} at{' '}
            <strong className="text-ink">
              {formatTime(booking.startsAt, tenant.timezone, tenant.country)}
            </strong>{' '}
            with {booking.staff.displayName}
          </p>
          {profile.data?.profile.address ? (
            <p className="mt-1 flex items-start gap-1.5 text-sm text-ink-faint">
              <MapPin className="mt-0.5 size-3.5 shrink-0" /> {profile.data.profile.address}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line/70 bg-surface/60 px-5 py-4 sm:px-7">
        <Link to={manageLink(booking)}>
          <Button icon={<CalendarClock className="size-4" />}>
            {booking.canChange ? 'Change or cancel' : 'View booking'}
          </Button>
        </Link>
        <Link to={manageLink(booking)}>
          <Button variant="secondary" icon={<CalendarCheck className="size-4" />}>
            Add to calendar
          </Button>
        </Link>
        {directions ? (
          <a href={directions} target="_blank" rel="noreferrer">
            <Button variant="secondary" icon={<Navigation className="size-4" />}>
              Directions
            </Button>
          </a>
        ) : null}
      </div>
    </section>
  );
};

interface Reminder {
  key: string;
  icon: ReactNode;
  tone: string;
  title: string;
  body: string;
  to: string;
  action: string;
}

/** What needs the client's attention, most urgent first; a calm "all set" when nothing does. */
const Reminders = ({
  bookings,
  upcoming,
  now,
  loading,
}: {
  bookings: ClientBooking[];
  upcoming: ClientBooking[];
  now: Date;
  loading: boolean;
}) => {
  const { tenant } = useTenant();
  const nowMs = now.getTime();
  const when = (iso: string) =>
    `${formatDay(iso, tenant.timezone, tenant.country)}, ${formatTime(iso, tenant.timezone, tenant.country)}`;
  const items: Reminder[] = [];

  for (const b of upcoming) {
    if (b.status === 'pending_payment' || (b.payment && !b.payment.paid)) {
      items.push({
        key: `pay-${b.id}`,
        icon: <CreditCard className="size-4" />,
        tone: 'bg-warn-soft text-warn',
        title: `Payment needed for ${b.service.name}`,
        body: b.payment
          ? `${formatMoney(b.payment.dueMinor, b.currency)} to keep your place.`
          : 'Finish paying to keep your place.',
        to: manageLink(b),
        action: 'Pay now',
      });
    }
  }
  for (const b of upcoming) {
    const ms = Date.parse(b.startsAt) - nowMs;
    if (ms > 0 && ms < 2 * DAY) {
      items.push({
        key: `soon-${b.id}`,
        icon: <AlarmClock className="size-4" />,
        tone: 'bg-brand-soft text-brand-ink',
        title: `${untilText(b.startsAt, now, tenant.timezone)}: ${b.service.name}`,
        body: `${formatTime(b.startsAt, tenant.timezone, tenant.country)} with ${b.staff.displayName}. Please arrive a few minutes early.`,
        to: manageLink(b),
        action: 'View',
      });
    }
    const until = Date.parse(b.changeableUntil);
    if (b.canChange && until > nowMs && until - nowMs < 3 * DAY) {
      items.push({
        key: `change-${b.id}`,
        icon: <CalendarClock className="size-4" />,
        tone: 'bg-accent-soft text-ink',
        title: 'Free changes end soon',
        body: `You can move or cancel ${b.service.name} until ${when(b.changeableUntil)}.`,
        to: manageLink(b),
        action: 'Change',
      });
    }
  }
  if (upcoming.length === 0) {
    const last = bookings
      .filter((b) => b.status === 'completed' || b.status === 'checked_in')
      .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))[0];
    if (last) {
      const weeks = Math.floor((nowMs - Date.parse(last.startsAt)) / (7 * DAY));
      if (weeks >= 4) {
        items.push({
          key: 'rebook',
          icon: <RotateCcw className="size-4" />,
          tone: 'bg-brand-soft text-brand-ink',
          title: `Time for your next ${last.service.name}?`,
          body: `Your last one was ${weeks} weeks ago.`,
          to: `/book/${last.service.id}`,
          action: 'Book again',
        });
      }
    }
  }

  return (
    <Panel title="Reminders" subtitle={items.length ? `${items.length} to look at` : undefined}>
      {loading ? (
        <Skeleton className="h-16" />
      ) : items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl bg-good-soft px-3 py-3 text-sm font-medium text-good">
          <BadgeCheck className="size-5 shrink-0" />
          You are all set. We will remind you before every visit.
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((r) => (
            <li key={r.key}>
              <Link
                to={r.to}
                className="group flex items-start gap-3 rounded-xl p-2 -mx-2 transition hover:bg-surface-muted"
              >
                <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${r.tone}`}>
                  {r.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{r.title}</span>
                  <span className="block text-sm text-ink-muted">{r.body}</span>
                </span>
                <span className="mt-1 shrink-0 text-sm font-semibold text-brand-ink group-hover:underline">
                  {r.action}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};

/** Visits in each of the last six months, so the client sees their routine at a glance. */
const VisitsChart = ({ bookings, now }: { bookings: ClientBooking[]; now: Date }) => {
  const { tenant } = useTenant();
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const monthKey = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tenant.timezone,
      year: 'numeric',
      month: '2-digit',
    })
      .format(d)
      .slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 15);
    return {
      key: monthKey(d),
      label: new Intl.DateTimeFormat(locale, { month: 'short' }).format(d),
    };
  });
  const visits = bookings.filter(
    (b) =>
      b.status !== 'cancelled' && b.status !== 'no_show' && Date.parse(b.startsAt) <= now.getTime(),
  );
  if (visits.length === 0) return null;
  const data = months.map((m) => {
    const value = visits.filter((b) => monthKey(new Date(b.startsAt)) === m.key).length;
    return { label: m.label, value, note: `${value} ${value === 1 ? 'visit' : 'visits'}` };
  });
  return (
    <Panel title="Your visits" subtitle="Last six months">
      <BarChart data={data} height={130} emphasis={5} ariaLabel="Visits per month" tickEvery={1} />
    </Panel>
  );
};
