import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { CalendarPlus, Check, Copy } from 'lucide-react';
import { can } from '@platform/contracts';
import {
  addDaysTo,
  formatDay,
  formatShortDate,
  formatTime,
  greeting,
  todayIn,
} from '@platform/sdk';
import {
  BarChart,
  Button,
  CalendarArt,
  CountUp,
  Donut,
  EmptyState,
  Panel,
  Segmented,
  Skeleton,
  Sparkline,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { bookingLink } from '../../lib/config';
import { compactMoney, wholeMoney } from '../../lib/money';
import { useNow } from '../../lib/use-now';
import { AppointmentRow } from './appointment-row';
import { dayRange } from './day-range';
import { DayTimeline } from './day-timeline';
import { InsightsSection } from './insights';

/** One number in the hero. The first one is bigger: it is the answer to "how busy are we". */
const HeroStat = ({
  label,
  children,
  note,
  trend,
}: {
  label: string;
  children: React.ReactNode;
  note: string;
  trend?: number[];
}) => (
  <div className="min-w-0 border-line py-1 sm:border-l sm:pl-6 sm:first:border-l-0 sm:first:pl-0">
    <p className="text-[13px] font-medium text-ink-muted">{label}</p>
    <div className="mt-1 flex items-end gap-3">
      <p className="font-display text-[2rem] leading-none font-bold tracking-tight text-ink sm:text-[2.5rem]">
        {children}
      </p>
      {trend && trend.length > 1 ? (
        <Sparkline values={trend} className="mb-1 hidden w-16 shrink-0 text-brand 2xl:block" />
      ) : null}
    </div>
    <p className="mt-2 text-xs text-ink-faint">{note}</p>
  </div>
);

const CopyButton = ({ slug }: { slug: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      onClick={() => {
        void navigator.clipboard?.writeText(bookingLink(slug));
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? 'Link copied' : 'Copy booking link'}
    </Button>
  );
};

/**
 * The first screen staff see. A bright hero card answers "how is today going" with the day's
 * numbers and every visit laid out per practitioner; below it sit the visit list with
 * one-tap check-in, the last two weeks of takings and what people are booking.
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
  const seesMoney = can(session.user.role, 'viewReports');
  const report = useQuery({
    queryKey: ['report', addDaysTo(today, -13), today],
    queryFn: () => api.report(addDaysTo(today, -13), today),
    enabled: seesMoney,
    staleTime: 5 * 60_000,
  });
  const [show, setShow] = useState<'next' | 'all'>('next');

  const now = useNow();
  const money = (minor: number) => wholeMoney(minor, business.currency);
  // "Dr. Omar Riaz" is greeted as "Dr. Omar", everyone else by first name.
  const nameParts = session.user.name.trim().split(/\s+/);
  const firstName = /^(dr|prof|mr|mrs|ms|miss)\.?$/i.test(nameParts[0] ?? '')
    ? nameParts.slice(0, 2).join(' ')
    : nameParts[0];
  const list = appointments.data ?? [];
  const active = list.filter((a) => a.status !== 'cancelled' && a.status !== 'no_show');
  const upcoming = active.filter((a) => Date.parse(a.endsAt) > now && a.status !== 'completed');
  const nextUp = upcoming[0];
  const expected = active.reduce((sum, a) => sum + a.priceMinor, 0);
  const arrived = list.filter((a) => a.status === 'checked_in' || a.status === 'completed').length;
  const shown = show === 'next' ? upcoming : list;

  const daily = report.data?.daily ?? [];
  const week = daily.slice(-7);
  const weekRevenue = week.reduce((sum, d) => sum + d.revenueMinor, 0);

  const serviceMix = new Map<string, number>();
  for (const a of active) serviceMix.set(a.service.name, (serviceMix.get(a.service.name) ?? 0) + 1);

  const summary =
    active.length === 0
      ? 'Your calendar is clear today.'
      : upcoming.length === 0
        ? 'Every visit today is done. Nice work.'
        : `${upcoming.length} ${upcoming.length === 1 ? 'visit' : 'visits'} still to come${
            nextUp
              ? `. Next up: ${nextUp.client.name} at ${formatTime(nextUp.startsAt, business.timezone, business.country)}`
              : ''
          }.`;

  return (
    <>
      <section className="relative mb-6 overflow-hidden rounded-[var(--radius-panel)] bg-surface p-6 text-ink ring-1 ring-line shadow-[var(--shadow-card)] sm:p-8">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-brand-soft"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 h-1.5 w-full bg-brand"
        />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-brand-ink">
                {formatDay(new Date(now).toISOString(), business.timezone, business.country)}
              </p>
              <h1 className="mt-2 text-[2.25rem] leading-[1.02] font-bold sm:text-[3rem]">
                {greeting(business.timezone)}, {firstName}
              </h1>
              <p className="mt-2 text-[15px] text-ink-muted">{summary}</p>
            </div>
            {can(session.user.role, 'manageBookings') ? (
              <div className="flex flex-wrap gap-2">
                <CopyButton slug={business.slug} />
                <Link to="/calendar">
                  <Button icon={<CalendarPlus className="size-4" />}>New booking</Button>
                </Link>
              </div>
            ) : (
              <Link to="/calendar">
                <Button variant="secondary">My calendar</Button>
              </Link>
            )}
          </div>

          <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 sm:gap-0">
            <HeroStat
              label="Visits today"
              note={`${list.length - active.length} cancelled or missed`}
            >
              <CountUp value={active.length} />
            </HeroStat>
            <HeroStat label="Arrived" note="Checked in or done">
              <CountUp value={arrived} />
              <span className="text-xl text-ink-faint"> / {active.length}</span>
            </HeroStat>
            <HeroStat label="Expected today" note="From visits still on the books">
              <CountUp value={expected} format={money} />
            </HeroStat>
            {seesMoney ? (
              <HeroStat
                label="Last 7 days"
                note={`${week.reduce((s, d) => s + d.bookings, 0)} visits`}
                trend={week.map((d) => d.revenueMinor)}
              >
                <CountUp value={weekRevenue} format={money} />
              </HeroStat>
            ) : null}
          </div>

          <div className="mt-8 border-t border-line pt-6">
            {appointments.isPending ? (
              <div className="flex flex-col gap-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="sheen h-9 rounded-md bg-surface-muted" />
                ))}
              </div>
            ) : (
              <DayTimeline appointments={list} dayStartMs={Date.parse(range.from)} now={now} />
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          title="Visits"
          subtitle={`${upcoming.length} to come, ${arrived} arrived`}
          action={
            <Segmented
              label="Which visits"
              value={show}
              onChange={setShow}
              options={[
                { value: 'next', label: 'Still to come' },
                { value: 'all', label: 'All today' },
              ]}
            />
          }
        >
          {appointments.isPending ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[72px]" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <EmptyState
              art={<CalendarArt />}
              title={list.length === 0 ? 'No bookings yet today' : 'Nobody else is due today'}
              body={
                list.length === 0
                  ? 'Share your booking link on WhatsApp or Instagram. New bookings appear here instantly.'
                  : 'Switch to "All today" to see the visits that are done.'
              }
            />
          ) : (
            <ul className="-mx-2 flex flex-col">
              {shown.map((appointment) => (
                <AppointmentRow
                  key={appointment.id}
                  appointment={appointment}
                  highlight={appointment.id === nextUp?.id}
                />
              ))}
            </ul>
          )}
        </Panel>

        <div className="flex flex-col gap-6">
          {seesMoney ? (
            <Panel title="Takings" subtitle="Last 14 days, from visits that took place">
              {report.isPending ? (
                <Skeleton className="h-[220px]" />
              ) : (
                <BarChart
                  ariaLabel="Takings per day for the last 14 days"
                  data={daily.map((d) => ({
                    label: formatShortDate(d.date, business.country),
                    value: d.revenueMinor,
                    note: `${d.bookings} ${d.bookings === 1 ? 'visit' : 'visits'}`,
                  }))}
                  emphasis={daily.length - 1}
                  format={(n) => compactMoney(n, business.currency)}
                  height={180}
                  tickEvery={4}
                />
              )}
            </Panel>
          ) : null}
          <Panel title="Today’s treatments" subtitle="What people booked">
            {serviceMix.size === 0 ? (
              <p className="text-sm text-ink-faint">Nothing booked yet.</p>
            ) : (
              <Donut
                ariaLabel="Share of today's visits by treatment"
                data={[...serviceMix.entries()].map(([label, value]) => ({ label, value }))}
                centre={<CountUp value={active.length} />}
                centreLabel="visits"
              />
            )}
          </Panel>
        </div>
      </div>
      {seesMoney ? <InsightsSection /> : null}
    </>
  );
};

/** "£1.2k" style for chart axes, where full amounts would crowd the labels. */
