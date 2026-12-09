import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  FileSignature,
  AlarmClock,
  ArrowRight,
  BadgeCheck,
  CalendarCheck,
  CalendarClock,
  ChevronRight,
  CreditCard,
  KeyRound,
  LogOut,
  MailCheck,
  MapPin,
  Navigation,
  PencilLine,
  Plus,
  RotateCcw,
  Sparkles,
  Bell,
  Wallet,
  type LucideIcon,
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
import { Avatar, Button, GlassBackdrop, GlassPanel, IconChip, Skeleton } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';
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

/**
 * The client's home, calm and in one column of attention: the next visit first, a quiet line
 * of their history, then every booking with filters. The side column holds only what helps
 * next: reminders, treatments to book again and their account.
 */
export const ClientDashboard = ({ session }: { session: CustomerSession }) => {
  const { api, tenant } = useTenant();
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
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const since = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(Math.min(Date.parse(customer.createdAt), ...done.map((b) => Date.parse(b.startsAt)))),
  );

  return (
    <div className="relative isolate flex flex-col gap-8">
      <GlassBackdrop />
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="hidden sm:block">
            <Avatar
              name={customer.name}
              src={customer.photo ? mediaUrl(customer.photo) : null}
              size="lg"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-[1.9rem] leading-tight font-bold text-ink sm:text-[2.3rem]">
              Hi {customer.name.split(' ')[0]}
            </h1>
            <p className="mt-0.5 text-sm text-ink-muted">
              Welcome back to {tenant.name}. Client since {since}.
            </p>
          </div>
        </div>
        <Link to="/" className="hidden sm:block">
          <Button size="lg" icon={<Plus className="size-4" />}>
            Book a visit
          </Button>
        </Link>
      </header>

      {!customer.emailVerified ? (
        <div className="-mt-3 flex flex-wrap items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-sm text-ink ring-1 ring-line">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-brand-ink">
            <MailCheck className="size-4" />
          </span>
          <p className="min-w-0 flex-1">
            Please confirm your email. We sent a link to <strong>{customer.email}</strong>.
          </p>
          <Button
            size="sm"
            variant="ghost"
            loading={resend.isPending}
            disabled={resend.isSuccess}
            onClick={() => resend.mutate()}
          >
            {resend.isSuccess ? 'Sent' : 'Send again'}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-8">
          {loading ? (
            <Skeleton className="h-64" />
          ) : (
            <NextVisit booking={upcoming[0] ?? null} more={upcoming.length - 1} />
          )}

          <dl className="grid grid-cols-3 gap-3">
            <Figure icon={CalendarClock} label="Coming up" value={String(upcoming.length)} />
            <Figure icon={CalendarCheck} label="Visits so far" value={String(done.length)} />
            <Figure
              icon={Wallet}
              label="Spent with us"
              value={formatMoney(spent, tenant.currency).replace(/\.00$/, '')}
            />
          </dl>

          <BookingsExplorer bookings={bookings} loading={loading} />
        </div>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-24 lg:self-start">
          <Reminders bookings={bookings} upcoming={upcoming} now={now} loading={loading} />
          {favourites.length > 0 ? (
            <GlassPanel title="Book again" icon={RotateCcw}>
              <ul className="-mx-2 -mt-1 flex flex-col">
                {favourites.slice(0, 3).map((s) => (
                  <li key={s.id}>
                    <Link
                      to={`/book/${s.id}`}
                      className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-muted"
                    >
                      <IconChip icon={Sparkles} tone="accent" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">
                          {s.name}
                        </span>
                        <span className="text-xs text-ink-muted">
                          {s.count} {s.count === 1 ? 'visit' : 'visits'}
                        </span>
                      </span>
                      <ArrowRight className="size-4 text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-brand" />
                    </Link>
                  </li>
                ))}
              </ul>
            </GlassPanel>
          ) : null}
          <AccountCard
            name={customer.name}
            email={customer.email}
            phone={customer.phone}
            photo={customer.photo}
            verified={customer.emailVerified}
            id={customer.id}
          />
        </aside>
      </div>
    </div>
  );
};

/** One number in the quiet history line under the next visit. */
const Figure = ({ icon, label, value }: { icon: LucideIcon; label: string; value: string }) => (
  <div className="glass flex min-w-0 flex-col gap-3 rounded-[1.25rem] p-4 sm:flex-row sm:items-center sm:p-5">
    <IconChip icon={icon} />
    <div className="min-w-0">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="num mt-0.5 truncate text-xl font-bold text-ink sm:text-2xl">{value}</dd>
    </div>
  </div>
);

/** Who is signed in, with their details folded away until they want to change them. */
const AccountCard = ({
  id,
  name,
  email,
  phone,
  photo,
  verified,
}: {
  id: string;
  name: string;
  email: string;
  phone: string;
  photo: string | null;
  verified: boolean;
}) => {
  const { tenant } = useTenant();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const signOut = () => {
    saveCustomerSession(tenant.slug, null);
    queryClient.removeQueries({ queryKey: ['account'] });
  };
  if (editing)
    return (
      <div className="flex flex-col gap-2">
        <ProfileCard key={id + phone} name={name} phone={phone} photo={photo} />
        <Button variant="ghost" onClick={() => setEditing(false)}>
          Done
        </Button>
      </div>
    );
  const row =
    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-ink transition hover:bg-surface-muted';
  return (
    <section className="glass rounded-[1.5rem] p-2">
      <div className="px-3 pt-3 pb-2">
        <p className="text-[15px] font-semibold text-ink">Your account</p>
        <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-ink-muted">
          {verified ? <BadgeCheck className="size-4 shrink-0 text-good" /> : null}
          <span className="truncate">{email}</span>
        </p>
        <p className="num mt-0.5 text-sm text-ink-muted">{phone}</p>
      </div>
      <div className="mt-1 border-t border-line pt-1">
        <button type="button" onClick={() => setEditing(true)} className={row}>
          <PencilLine className="size-4 text-ink-faint" />
          <span className="flex-1">Edit name, phone or photo</span>
          <ChevronRight className="size-4 text-ink-faint" />
        </button>
        <Link to="/account/forgot" className={row}>
          <KeyRound className="size-4 text-ink-faint" />
          <span className="flex-1">Change password</span>
          <ChevronRight className="size-4 text-ink-faint" />
        </Link>
        <button type="button" onClick={signOut} className={row}>
          <LogOut className="size-4 text-ink-faint" />
          <span className="flex-1">Sign out</span>
        </button>
      </div>
    </section>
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

/** The next visit, given room: a calm date block, what and with whom, and what to do next. */
const NextVisit = ({ booking, more }: { booking: ClientBooking | null; more: number }) => {
  const { api, tenant } = useTenant();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const [now] = useState(() => new Date());
  if (!booking) {
    return (
      <div className="glass flex flex-col items-start gap-5 rounded-[1.75rem] p-6 sm:flex-row sm:items-center sm:p-8">
        <IconChip icon={Sparkles} tone="accent" size="lg" />
        <div className="flex-1">
          <h2 className="text-2xl font-bold text-ink">Nothing booked right now</h2>
          <p className="mt-1 text-ink-muted">Pick a treatment and a time. It takes a minute.</p>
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
    <section aria-label="Your next visit" className="animate-rise">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold tracking-wide text-ink-muted uppercase">
          Your next visit
        </h2>
        {more > 0 ? (
          <a href="#visits" className="text-sm font-semibold text-brand-ink hover:underline">
            {more} more coming up
          </a>
        ) : null}
      </div>
      <div className="glass overflow-hidden rounded-[1.75rem]">
        <div className="relative flex items-start gap-4 p-5 sm:items-center sm:gap-6 sm:p-8">
          <span
            aria-hidden
            className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-accent-soft opacity-70"
          />
          <div className="relative flex w-[4.5rem] shrink-0 flex-col items-center rounded-2xl bg-brand py-3 leading-none text-on-brand/80 sm:w-28 sm:py-4">
            <span className="text-xs font-semibold tracking-wider uppercase">
              {part({ month: 'short' })}
            </span>
            <span className="num mt-2 text-[2rem] font-bold text-on-brand sm:text-5xl">
              {part({ day: 'numeric' })}
            </span>
            <span className="mt-2 text-xs font-medium">
              <span className="sm:hidden">{part({ weekday: 'short' })}</span>
              <span className="hidden sm:inline">{part({ weekday: 'long' })}</span>
            </span>
          </div>
          <div className="relative min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-ink">
                <AlarmClock className="size-3.5" />
                {untilText(booking.startsAt, now, tenant.timezone)}
              </span>
              <StatusBadge status={booking.status} />
            </div>
            <h3 className="mt-3 text-[1.4rem] leading-tight font-bold text-ink sm:text-[2rem]">
              {booking.service.name}
              {booking.service.packageName ? (
                <span className="font-semibold text-ink-muted">
                  , {booking.service.packageName}
                </span>
              ) : null}
            </h3>
            <p className="mt-2 text-[15px] text-ink-muted">
              <strong className="font-semibold text-ink">
                {formatTime(booking.startsAt, tenant.timezone, tenant.country)}
              </strong>{' '}
              on {formatDay(booking.startsAt, tenant.timezone, tenant.country)} with{' '}
              {booking.staff.displayName}
            </p>
            {profile.data?.profile.address ? (
              <p className="mt-1.5 flex items-start gap-1.5 text-sm text-ink-faint">
                <MapPin className="mt-0.5 size-3.5 shrink-0" /> {profile.data.profile.address}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-line/70 bg-surface/40 px-6 py-4 sm:px-8">
          <Link to={manageLink(booking)}>
            <Button icon={<CalendarClock className="size-4" />}>
              {booking.canChange ? 'Change or cancel' : 'View booking'}
            </Button>
          </Link>
          <Link to={manageLink(booking)}>
            <Button variant="ghost" icon={<CalendarCheck className="size-4" />}>
              Add to calendar
            </Button>
          </Link>
          {directions ? (
            <a href={directions} target="_blank" rel="noreferrer">
              <Button variant="ghost" icon={<Navigation className="size-4" />}>
                Directions
              </Button>
            </a>
          ) : null}
        </div>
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
    const left = b.forms.required - b.forms.done;
    if (left > 0) {
      items.push({
        key: `forms-${b.id}`,
        icon: <FileSignature className="size-4" />,
        tone: 'bg-brand text-on-brand',
        title: `${left === 1 ? 'A form' : `${left} forms`} to fill in for ${b.service.name}`,
        body: 'Consent and health questions, before your visit. Takes a few minutes.',
        to: `${manageLink(b)}#forms`,
        action: 'Fill in',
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
    <GlassPanel
      title="For you"
      icon={Bell}
      subtitle={items.length ? `${items.length} to look at` : undefined}
    >
      {loading ? (
        <Skeleton className="h-16" />
      ) : items.length === 0 ? (
        <p className="flex items-center gap-2.5 text-sm text-ink-muted">
          <BadgeCheck className="size-5 shrink-0 text-good" />
          You are all set. We will remind you before every visit.
        </p>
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
                  <span className="mt-1 inline-block text-sm font-semibold text-brand-ink group-hover:underline">
                    {r.action}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </GlassPanel>
  );
};
