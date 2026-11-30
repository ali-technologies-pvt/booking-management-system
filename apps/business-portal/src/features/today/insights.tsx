import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Lightbulb, Minus } from 'lucide-react';
import type { Insights } from '@platform/contracts';
import { formatShortDate } from '@platform/sdk';
import { Avatar, CountUp, Panel, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { wholeMoney } from '../../lib/money';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Monday first, the way most diaries read. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const change = (current: number, previous: number) =>
  previous === 0 ? (current === 0 ? 0 : null) : Math.round(((current - previous) / previous) * 100);

const Delta = ({
  current,
  previous,
  dark,
}: {
  current: number;
  previous: number;
  dark?: boolean;
}) => {
  const value = change(current, previous);
  const up = value === null || value > 0;
  const flat = value === 0;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        dark
          ? 'bg-on-brand/15 text-on-brand'
          : flat
            ? 'bg-surface-muted text-ink-muted'
            : up
              ? 'bg-good-soft text-good'
              : 'bg-bad-soft text-bad',
      )}
    >
      {flat ? (
        <Minus className="size-3" />
      ) : up ? (
        <ArrowUpRight className="size-3" />
      ) : (
        <ArrowDownRight className="size-3" />
      )}
      {value === null ? 'New' : `${Math.abs(value)}%`}
    </span>
  );
};

const Kpi = ({
  label,
  value,
  previous,
  format,
  featured,
}: {
  label: string;
  value: number;
  previous: number;
  format?: (n: number) => string;
  featured?: boolean;
}) => (
  <div
    className={clsx(
      'flex flex-col gap-3 rounded-[var(--radius-card)] p-5',
      featured ? 'bg-brand text-on-brand' : 'bg-surface ring-1 ring-line',
    )}
  >
    <p className={clsx('text-sm font-medium', featured ? 'text-on-brand/80' : 'text-ink-muted')}>
      {label}
    </p>
    <p
      className={clsx(
        'font-display text-[2rem] leading-none font-bold tracking-tight',
        featured ? 'text-on-brand' : 'text-ink',
      )}
    >
      <CountUp value={value} format={format} />
    </p>
    <div className="flex items-center gap-2">
      <Delta current={value} previous={previous} dark={featured} />
      <span className={clsx('text-xs', featured ? 'text-on-brand/70' : 'text-ink-faint')}>
        vs {format ? format(previous) : previous} last month
      </span>
    </div>
  </div>
);

/** A ring that fills to the week's booked share. */
const Gauge = ({ fill }: { fill: number | null }) => {
  const r = 52;
  const c = 2 * Math.PI * r;
  const share = (fill ?? 0) / 100;
  return (
    <div className="relative grid size-36 shrink-0 place-items-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="12"
          className="stroke-surface-muted"
        />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="12"
          strokeLinecap="round"
          className="stroke-brand transition-[stroke-dashoffset] duration-1000 ease-out"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, share))}
        />
      </svg>
      <div className="text-center">
        <p className="font-display text-3xl leading-none font-bold text-ink">
          {fill === null ? '–' : <CountUp value={fill} format={(n) => `${Math.round(n)}%`} />}
        </p>
        <p className="mt-1 text-xs text-ink-muted">booked</p>
      </div>
    </div>
  );
};

const hoursText = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

const WeekAhead = ({ data }: { data: Insights['weekAhead'] }) => {
  const business = useBusiness();
  const free = Math.max(0, data.openMinutes - data.bookedMinutes);
  return (
    <Panel title="The week ahead" subtitle="Booked time against working hours, next 7 days">
      <div className="flex flex-wrap items-center gap-6">
        <Gauge fill={data.fill} />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-muted">
            <span className="font-semibold text-ink">{hoursText(data.bookedMinutes)}</span> booked,{' '}
            <span className="font-semibold text-ink">{hoursText(free)}</span> still free
          </p>
          <div className="mt-4 flex h-28 gap-2" role="img" aria-label="Booked share per day">
            {data.days.map((day, i) => {
              const share = day.openMinutes ? day.bookedMinutes / day.openMinutes : 0;
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <div
                    className="relative w-full flex-1 overflow-hidden rounded-md bg-surface-muted"
                    title={`${formatShortDate(day.date, business.country)}: ${day.openMinutes ? `${Math.round(share * 100)}% booked` : 'closed'}`}
                  >
                    <div
                      className={clsx(
                        'absolute inset-x-0 bottom-0 origin-bottom rounded-md animate-grow-y',
                        i === 0 ? 'bg-brand-accent' : 'bg-brand',
                      )}
                      style={{
                        height: `${Math.round(share * 100)}%`,
                        animationDelay: `${i * 60}ms`,
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-ink-muted">
                    {i === 0
                      ? 'Today'
                      : WEEKDAY_SHORT[new Date(`${day.date}T12:00:00Z`).getUTCDay()]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {data.staff.length > 1 ? (
        <ul className="mt-6 grid gap-3 border-t border-line pt-5 sm:grid-cols-2">
          {data.staff.map((s) => (
            <li key={s.staffId} className="flex items-center gap-3">
              <Avatar name={s.name} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-ink">{s.name}</span>
                  <span className="num font-semibold text-ink">
                    {s.fill === null ? 'Off' : `${s.fill}%`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full origin-left rounded-full bg-brand animate-grow-x"
                    style={{ width: `${s.fill ?? 0}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
};

const hourLabel = (hour: number, country: string) =>
  country === 'GB'
    ? `${String(hour).padStart(2, '0')}:00`
    : `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? 'am' : 'pm'}`;

const Heatmap = ({ cells }: { cells: Insights['heatmap'] }) => {
  const business = useBusiness();
  const [hover, setHover] = useState<string | null>(null);
  const hours = cells.map((c) => c.hour);
  const first = cells.length ? Math.min(8, ...hours) : 9;
  const last = cells.length ? Math.max(18, ...hours) : 18;
  const range = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const lookup = new Map(cells.map((c) => [`${c.weekday}:${c.hour}`, c.visits]));
  const max = Math.max(1, ...cells.map((c) => c.visits));
  const busiest = [...cells].sort((a, b) => b.visits - a.visits)[0];
  const shade = (n: number) => {
    if (n === 0) return 'bg-surface-muted';
    const level = n / max;
    if (level > 0.75) return 'bg-brand';
    if (level > 0.5) return 'bg-brand/70';
    if (level > 0.25) return 'bg-brand/45';
    return 'bg-brand/20';
  };
  return (
    <Panel
      title="Busiest times"
      subtitle={
        busiest
          ? `Last 90 days. Peak: ${WEEKDAY_SHORT[busiest.weekday]} at ${hourLabel(busiest.hour, business.country)}`
          : 'Last 90 days'
      }
    >
      {cells.length === 0 ? (
        <p className="text-sm text-ink-faint">This fills in as visits happen.</p>
      ) : (
        <div className="overflow-x-auto">
          <div
            className="grid min-w-[520px] gap-1"
            style={{ gridTemplateColumns: `40px repeat(${range.length}, minmax(0, 1fr))` }}
          >
            <span />
            {range.map((h) => (
              <span key={h} className="text-center text-[10px] text-ink-faint">
                {h % 2 === 0 ? hourLabel(h, business.country) : ''}
              </span>
            ))}
            {WEEK_ORDER.map((weekday) => (
              <Fragment key={weekday}>
                <span className="self-center text-xs font-medium text-ink-muted">
                  {WEEKDAY_SHORT[weekday]}
                </span>
                {range.map((hour) => {
                  const key = `${weekday}:${hour}`;
                  const n = lookup.get(key) ?? 0;
                  return (
                    <span
                      key={key}
                      onMouseEnter={() => setHover(key)}
                      onMouseLeave={() => setHover(null)}
                      title={`${WEEKDAY_SHORT[weekday]} ${hourLabel(hour, business.country)}: ${n} ${n === 1 ? 'visit' : 'visits'}`}
                      className={clsx(
                        'aspect-square rounded-[5px] transition',
                        shade(n),
                        hover === key && 'ring-2 ring-ink',
                      )}
                    />
                  );
                })}
              </Fragment>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
            Quiet
            {['bg-surface-muted', 'bg-brand/20', 'bg-brand/45', 'bg-brand/70', 'bg-brand'].map(
              (c) => (
                <span key={c} className={clsx('size-3 rounded-[3px]', c)} />
              ),
            )}
            Busy
          </div>
        </div>
      )}
    </Panel>
  );
};

const Tips = ({ tips }: { tips: Insights['tips'] }) => (
  <section className="flex flex-col gap-3 rounded-[var(--radius-panel)] bg-surface p-6 text-ink ring-1 ring-line">
    <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-accent text-on-accent">
        <Lightbulb className="size-4" />
      </span>{' '}
      Ideas for you
    </h2>
    {tips.length === 0 ? (
      <p className="text-sm text-ink-muted">
        Things look healthy. New ideas show up here as your numbers change.
      </p>
    ) : (
      <ul className="flex flex-col gap-3">
        {tips.map((tip) => (
          <li key={tip.kind} className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
            <p className="font-semibold">{tip.title}</p>
            <p className="mt-1 text-sm text-ink-muted">{tip.body}</p>
            <Link
              to={tip.action.to}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-sm font-semibold text-on-brand transition hover:opacity-90"
            >
              {tip.action.label} <ArrowRight className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    )}
  </section>
);

const TopClients = ({ data }: { data: Insights['clients'] }) => {
  const business = useBusiness();
  const money = (minor: number) => wholeMoney(minor, business.currency);
  return (
    <Panel
      title="Best clients"
      subtitle={
        data.returningShare === null
          ? 'By spend, last 12 months'
          : `${data.returningShare}% of recent visits were from returning clients`
      }
    >
      {data.top.length === 0 ? (
        <p className="text-sm text-ink-faint">Your regulars show up here.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-line">
          {data.top.map((c, i) => (
            <li key={c.clientId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <span className="num w-4 text-sm font-semibold text-ink-faint">{i + 1}</span>
              <Avatar name={c.name} size="sm" />
              <div className="min-w-0 flex-1">
                <Link
                  to={`/clients?open=${c.clientId}`}
                  className="block truncate font-medium text-ink hover:text-brand"
                >
                  {c.name}
                </Link>
                <p className="text-xs text-ink-muted">
                  {c.visits} {c.visits === 1 ? 'visit' : 'visits'}, last on{' '}
                  {formatShortDate(c.lastVisit, business.country)}
                </p>
              </div>
              <span className="num font-semibold text-ink">{money(c.spentMinor)}</span>
            </li>
          ))}
        </ol>
      )}
      {data.dueBack > 0 ? (
        <Link
          to="/campaigns"
          className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-ink transition hover:ring-1 hover:ring-brand"
        >
          <span>
            <span className="font-semibold">{data.dueBack}</span> clients haven’t been back in 2
            months
          </span>
          <ArrowRight className="size-4 text-brand" />
        </Link>
      ) : null}
    </Panel>
  );
};

const Heading = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="mb-4 flex items-end justify-between gap-3">
    <h2 className="font-display text-2xl font-bold text-ink">{children}</h2>
    {action}
  </div>
);

/** The owner's view of how the business is doing, under the day's visits. */
export const InsightsSection = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const insights = useQuery({
    queryKey: ['insights'],
    queryFn: api.insights,
    staleTime: 5 * 60_000,
  });
  const money = (minor: number) => wholeMoney(minor, business.currency);
  const data = insights.data;

  return (
    <section className="mt-10">
      <Heading
        action={
          <Link to="/reports" className="text-sm font-semibold text-brand hover:underline">
            Full reports
          </Link>
        }
      >
        How the business is doing
      </Heading>
      {!data ? (
        insights.isError ? null : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-36" />
            ))}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              featured
              label="Earned this month"
              value={data.month.earnedMinor.current}
              previous={data.month.earnedMinor.previous}
              format={money}
            />
            <Kpi
              label="Visits this month"
              value={data.month.visits.current}
              previous={data.month.visits.previous}
            />
            <Kpi
              label="New clients"
              value={data.month.newClients.current}
              previous={data.month.newClients.previous}
            />
            <Kpi
              label="Average per visit"
              value={data.month.averageMinor.current}
              previous={data.month.averageMinor.previous}
              format={money}
            />
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <WeekAhead data={data.weekAhead} />
            <Heatmap cells={data.heatmap} />
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <TopClients data={data.clients} />
            <Tips tips={data.tips} />
          </div>
        </div>
      )}
    </section>
  );
};
