import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  CalendarCheck,
  CalendarPlus,
  Check,
  Clock3,
  Copy,
  Receipt,
  Sparkles,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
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
  AreaChart,
  Button,
  CalendarArt,
  CountUp,
  Donut,
  EmptyState,
  Panel,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { bookingLink } from '../../lib/config';
import { compactMoney, wholeMoney } from '../../lib/money';
import { useNow } from '../../lib/use-now';
import { AppointmentRow } from './appointment-row';
import { dayRange } from './day-range';
import { DayTimeline } from './day-timeline';
import { Delta, Heatmap, KpiCard, Tips, TopClients, WeekAhead } from './insights';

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

type Period = '7' | '30' | '90';
const periodName: Record<Period, string> = { '7': '7 days', '30': '30 days', '90': '90 days' };

/** A small figure on the schedule card: label above, number below. */
const DayFigure = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 rounded-xl bg-canvas px-4 py-3 ring-1 ring-line">
    <p className="text-xs font-medium text-ink-muted">{label}</p>
    <p className="num mt-1 text-xl leading-tight font-bold text-ink">{children}</p>
  </div>
);

const Section = ({ title, action }: { title: string; action?: React.ReactNode }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">{title}</h2>
    {action}
  </div>
);

/**
 * The first screen staff see. For owners and managers it opens on how the business is doing
 * (headline numbers, takings over time, treatment mix) and then today's schedule; for the rest
 * of the team it is today's schedule first. Every chart follows the business's own colours.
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
  const [period, setPeriod] = useState<Period>('30');
  const days = Number(period);
  const current = useQuery({
    queryKey: ['report', addDaysTo(today, 1 - days), today],
    queryFn: () => api.report(addDaysTo(today, 1 - days), today),
    enabled: seesMoney,
    staleTime: 5 * 60_000,
  });
  const previous = useQuery({
    queryKey: ['report', addDaysTo(today, 1 - 2 * days), addDaysTo(today, -days)],
    queryFn: () => api.report(addDaysTo(today, 1 - 2 * days), addDaysTo(today, -days)),
    enabled: seesMoney,
    staleTime: 5 * 60_000,
  });
  const insights = useQuery({
    queryKey: ['insights'],
    queryFn: api.insights,
    enabled: seesMoney,
    staleTime: 5 * 60_000,
  });
  const [show, setShow] = useState<'next' | 'all'>('next');

  const now = useNow();
  const money = (minor: number) => wholeMoney(minor, business.currency);
  const compact = (minor: number) => compactMoney(minor, business.currency);
  // "Dr. Omar Riaz" is greeted as "Dr. Omar", everyone else by first name.
  const nameParts = session.user.name.trim().split(/\s+/);
  const firstName = /^(dr|prof|mr|mrs|ms|miss)\.?$/i.test(nameParts[0] ?? '')
    ? nameParts.slice(0, 2).join(' ')
    : nameParts[0];
  const list = appointments.data ?? [];
  const active = list.filter((a) => a.status !== 'cancelled' && a.status !== 'no_show');
  const upcoming = active.filter((a) => Date.parse(a.endsAt) > now && a.status !== 'completed');
  const nextUp = upcoming[0];
  const expected = active.reduce((sum, a) => sum + a.priceMinor - (a.discountMinor ?? 0), 0);
  const arrived = list.filter((a) => a.status === 'checked_in' || a.status === 'completed').length;
  const shown = show === 'next' ? upcoming : list;

  const cur = current.data;
  const prev = previous.data;
  const daily = cur?.daily ?? [];
  const visits = daily.reduce((sum, d) => sum + d.bookings, 0);
  const prevVisits = (prev?.daily ?? []).reduce((sum, d) => sum + d.bookings, 0);
  const earned = cur?.totals.earnedMinor ?? 0;
  const prevEarned = prev?.totals.earnedMinor ?? 0;
  const average = (cur?.totals.completed ?? 0) > 0 ? earned / (cur?.totals.completed ?? 1) : 0;
  const prevAverage =
    (prev?.totals.completed ?? 0) > 0 ? prevEarned / (prev?.totals.completed ?? 1) : 0;
  const vsLabel = `vs previous ${periodName[period]}`;
  // Weekly sums for the 90-day sparkline, so it shows a trend rather than daily noise.
  const trendOf = (pick: (d: (typeof daily)[number]) => number) => {
    const values = daily.map(pick);
    if (values.length <= 31) return values;
    const weeks: number[] = [];
    for (let i = 0; i < values.length; i += 7)
      weeks.push(values.slice(i, i + 7).reduce((s, v) => s + v, 0));
    return weeks;
  };

  // 90 days of daily points is noise; show weeks instead (the same weeks for the earlier period).
  const byWeek = days > 31;
  const bucket = <T,>(values: T[], sum: (items: T[]) => number) => {
    if (!byWeek) return values.map((v) => sum([v]));
    const out: number[] = [];
    for (let i = 0; i < values.length; i += 7) out.push(sum(values.slice(i, i + 7)));
    return out;
  };
  const chartPoints = byWeek
    ? Array.from({ length: Math.ceil(daily.length / 7) }, (_, w) => {
        const week = daily.slice(w * 7, w * 7 + 7);
        const n = week.reduce((s, d) => s + d.bookings, 0);
        return {
          label: formatShortDate(week[0]?.date ?? today, business.country),
          value: week.reduce((s, d) => s + d.revenueMinor, 0),
          note: `Week starting then, ${n} ${n === 1 ? 'visit' : 'visits'}`,
        };
      })
    : daily.map((d) => ({
        label: formatShortDate(d.date, business.country),
        value: d.revenueMinor,
        note: `${d.bookings} ${d.bookings === 1 ? 'visit' : 'visits'}`,
      }));
  const comparePoints = bucket(prev?.daily ?? [], (items) =>
    items.reduce((s, d) => s + d.revenueMinor, 0),
  );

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

  const header = (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <p className="text-sm font-semibold tracking-wide text-brand-ink uppercase">
          {formatDay(new Date(now).toISOString(), business.timezone, business.country)}
        </p>
        <h1 className="mt-2 text-[2.25rem] leading-[1.02] font-bold text-ink sm:text-[3rem]">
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
    </header>
  );

  const schedule = (
    <Panel
      title="Today’s schedule"
      subtitle="Every visit, per team member"
      action={
        <Link to="/calendar" className="text-sm font-semibold text-brand-ink hover:underline">
          Open calendar
        </Link>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <DayFigure label="Visits">
          <CountUp value={active.length} />
        </DayFigure>
        <DayFigure label="Arrived">
          <CountUp value={arrived} />
          <span className="text-base font-semibold text-ink-faint"> / {active.length}</span>
        </DayFigure>
        <DayFigure label="Still to come">
          <CountUp value={upcoming.length} />
        </DayFigure>
        <DayFigure label="Expected">
          <CountUp value={expected} format={money} />
        </DayFigure>
      </div>
      <div className="mt-6">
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
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <h3 className="text-[15px] font-semibold text-ink">Visits</h3>
        <Segmented
          label="Which visits"
          value={show}
          onChange={setShow}
          options={[
            { value: 'next', label: 'Still to come' },
            { value: 'all', label: 'All today' },
          ]}
        />
      </div>
      <div className="mt-3">
        {appointments.isPending ? (
          <div className="flex flex-col gap-2">
            {[0, 1, 2].map((i) => (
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
      </div>
    </Panel>
  );

  if (!seesMoney)
    return (
      <>
        {header}
        {schedule}
      </>
    );

  const loading = current.isPending || previous.isPending;
  const mix = (cur?.services ?? []).map((s) => ({
    label: s.name,
    value: s.revenueMinor,
    note: `${s.bookings} ${s.bookings === 1 ? 'visit' : 'visits'}`,
  }));

  return (
    <>
      {header}

      <Section
        title="Performance"
        action={
          <Segmented
            label="Period"
            value={period}
            onChange={setPeriod}
            options={[
              { value: '7', label: '7 days' },
              { value: '30', label: '30 days' },
              { value: '90', label: '90 days' },
            ]}
          />
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading
          ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[178px]" />)
          : [
              <KpiCard
                key="earned"
                featured
                label="Takings"
                icon={<Wallet className="size-[18px]" />}
                value={earned}
                format={money}
                previous={prevEarned}
                compareLabel={vsLabel}
                trend={trendOf((d) => d.revenueMinor)}
              />,
              <KpiCard
                key="visits"
                label="Visits"
                icon={<CalendarCheck className="size-[18px]" />}
                value={visits}
                previous={prevVisits}
                compareLabel={vsLabel}
                trend={trendOf((d) => d.bookings)}
              />,
              <KpiCard
                key="average"
                label="Average per visit"
                icon={<Receipt className="size-[18px]" />}
                value={average}
                format={money}
                previous={prevAverage}
                compareLabel={vsLabel}
              />,
              <KpiCard
                key="new"
                label="New clients"
                icon={<UserPlus className="size-[18px]" />}
                value={cur?.totals.newClients ?? 0}
                previous={prev?.totals.newClients ?? 0}
                compareLabel={vsLabel}
                footer={
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <Delta
                      current={cur?.totals.newClients ?? 0}
                      previous={prev?.totals.newClients ?? 0}
                    />
                    <span className="text-xs text-ink-faint">
                      {cur?.totals.onlineShare === null || cur?.totals.onlineShare === undefined
                        ? vsLabel
                        : `${cur.totals.onlineShare}% booked online`}
                    </span>
                  </div>
                }
              />,
            ]}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <Panel
          title="Takings over time"
          subtitle={`From visits that took place, ${byWeek ? 'week by week' : 'day by day'}`}
          action={
            <Link to="/reports" className="text-sm font-semibold text-brand-ink hover:underline">
              Full reports
            </Link>
          }
        >
          {loading ? (
            <Skeleton className="h-[300px]" />
          ) : (
            <>
              <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="num text-[2rem] leading-none font-bold text-ink">{money(earned)}</p>
                <Delta current={earned} previous={prevEarned} />
                <span className="text-xs text-ink-faint">
                  {money(prevEarned)} the {periodName[period]} before
                </span>
              </div>
              <AreaChart
                ariaLabel={`Takings per day for the last ${periodName[period]}`}
                data={chartPoints}
                seriesLabel={`Last ${periodName[period]}`}
                compare={{
                  label: `Previous ${periodName[period]}`,
                  values: comparePoints,
                }}
                format={money}
                axisFormat={compact}
                height={240}
                emptyText="Takings appear here after your first visits"
              />
            </>
          )}
        </Panel>
        <Panel title="Treatment mix" subtitle={`Share of booked value, last ${periodName[period]}`}>
          {loading ? (
            <Skeleton className="h-[300px]" />
          ) : mix.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="size-5" />}
              title="No treatments yet"
              body="Once visits take place, you will see which treatments bring in the most."
            />
          ) : (
            <Donut
              ariaLabel="Share of takings by treatment"
              data={mix}
              format={compact}
              centre={compact(mix.reduce((s, m) => s + m.value, 0))}
              centreLabel="booked value"
            />
          )}
        </Panel>
      </div>

      <div className="mt-10">
        <Section title="Today" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          {schedule}
          {insights.data ? (
            <WeekAhead data={insights.data.weekAhead} />
          ) : insights.isError ? null : (
            <Skeleton className="h-[420px]" />
          )}
        </div>
      </div>

      {insights.data ? (
        <div className="mt-10">
          <Section
            title="Clients and busy times"
            action={
              <Link
                to="/clients"
                className="flex items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline"
              >
                <Users className="size-4" /> All clients
              </Link>
            }
          />
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <Heatmap cells={insights.data.heatmap} />
            <TopClients data={insights.data.clients} />
          </div>
          <div className="mt-10">
            <Tips tips={insights.data.tips} />
          </div>
        </div>
      ) : null}
      <p className="mt-10 flex items-center gap-2 text-xs text-ink-faint">
        <Clock3 className="size-3.5" /> Numbers update every few minutes.
      </p>
    </>
  );
};
