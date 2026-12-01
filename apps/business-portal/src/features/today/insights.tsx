import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Lightbulb, Minus } from 'lucide-react';
import type { Insights } from '@platform/contracts';
import { formatShortDate } from '@platform/sdk';
import { Avatar, CountUp, Panel, Sparkline } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { wholeMoney } from '../../lib/money';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** Monday first, the way most diaries read. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const change = (current: number, previous: number) =>
  previous === 0 ? (current === 0 ? 0 : null) : Math.round(((current - previous) / previous) * 100);

/** Up, down or flat against an earlier period, with an arrow so colour is never the only cue. */
export const Delta = ({
  current,
  previous,
  onBrand,
}: {
  current: number;
  previous: number;
  onBrand?: boolean;
}) => {
  const value = change(current, previous);
  const up = value === null || value > 0;
  const flat = value === 0;
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold',
        onBrand
          ? 'bg-on-brand/15 text-on-brand'
          : flat
            ? 'bg-surface-muted text-ink-muted'
            : up
              ? 'bg-good-soft text-good'
              : 'bg-bad-soft text-bad',
      )}
    >
      {flat ? (
        <Minus className="size-3.5" />
      ) : up ? (
        <ArrowUpRight className="size-3.5" />
      ) : (
        <ArrowDownRight className="size-3.5" />
      )}
      {value === null ? 'New' : `${Math.abs(value)}%`}
    </span>
  );
};

/**
 * One headline number: a label with its icon, the number large, then how it compares with
 * the period before and a small trend. The featured card is a solid block of the brand colour.
 */
export const KpiCard = ({
  label,
  icon,
  value,
  format,
  previous,
  compareLabel,
  trend,
  featured,
  footer,
}: {
  label: string;
  icon: ReactNode;
  value: number;
  format?: (n: number) => string;
  previous?: number;
  compareLabel?: string;
  trend?: number[];
  featured?: boolean;
  footer?: ReactNode;
}) => (
  <div
    className={clsx(
      'relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] p-5 sm:p-6',
      featured ? 'bg-brand text-on-brand' : 'bg-surface text-ink ring-1 ring-line',
    )}
  >
    <div className="flex items-center justify-between gap-3">
      <p className={clsx('text-sm font-medium', featured ? 'text-on-brand/85' : 'text-ink-muted')}>
        {label}
      </p>
      <span
        className={clsx(
          'grid size-9 shrink-0 place-items-center rounded-xl',
          featured ? 'bg-on-brand/15 text-on-brand' : 'bg-brand-soft text-brand-ink',
        )}
      >
        {icon}
      </span>
    </div>
    <p className="num mt-4 truncate text-[2.25rem] leading-none font-bold tracking-tight 2xl:text-[2.5rem]">
      <CountUp value={value} format={format} />
    </p>
    <div className="mt-auto pt-5">
      {footer ?? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {previous !== undefined ? (
            <Delta current={value} previous={previous} onBrand={featured} />
          ) : null}
          {compareLabel ? (
            <span className={clsx('text-xs', featured ? 'text-on-brand/75' : 'text-ink-faint')}>
              {compareLabel}
            </span>
          ) : null}
        </div>
      )}
    </div>
    {trend && trend.length > 1 ? (
      <Sparkline
        values={trend}
        className="-mx-1 mt-4 h-12 w-[calc(100%+0.5rem)]"
        colour={featured ? 'var(--on-brand, #ffffff)' : 'var(--brand, #1f5a48)'}
      />
    ) : null}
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
          strokeWidth="10"
          className="stroke-surface-muted"
        />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          className="stroke-brand transition-[stroke-dashoffset] duration-1000 ease-out"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, share))}
        />
      </svg>
      <div className="text-center">
        <p className="num text-[2rem] leading-none font-bold text-ink">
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

/** How full the next seven days are: a gauge for the week and a column per day. */
export const WeekAhead = ({ data }: { data: Insights['weekAhead'] }) => {
  const business = useBusiness();
  const [hover, setHover] = useState<number | null>(null);
  const free = Math.max(0, data.openMinutes - data.bookedMinutes);
  return (
    <Panel title="The week ahead" subtitle="Booked time against working hours">
      <div className="flex flex-wrap items-center gap-5">
        <Gauge fill={data.fill} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
          <p className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-ink-muted">
              <span className="size-2.5 rounded-full bg-brand" /> Booked
            </span>
            <span className="num font-semibold text-ink">{hoursText(data.bookedMinutes)}</span>
          </p>
          <p className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-ink-muted">
              <span className="size-2.5 rounded-full bg-surface-muted ring-1 ring-line" /> Still
              free
            </span>
            <span className="num font-semibold text-ink">{hoursText(free)}</span>
          </p>
        </div>
      </div>
      <div
        className="mt-6 flex h-36 gap-2"
        role="img"
        aria-label="Booked share per day"
        onMouseLeave={() => setHover(null)}
      >
        {data.days.map((day, i) => {
          const share = day.openMinutes ? day.bookedMinutes / day.openMinutes : 0;
          const pct = Math.round(share * 100);
          return (
            <div
              key={day.date}
              className="flex flex-1 flex-col items-center gap-2"
              onMouseEnter={() => setHover(i)}
              title={`${formatShortDate(day.date, business.country)}: ${day.openMinutes ? `${pct}% booked` : 'closed'}`}
            >
              <span
                className={clsx(
                  'num text-[11px] font-semibold',
                  hover === i || hover === null ? 'text-ink' : 'text-ink-faint',
                )}
              >
                {day.openMinutes ? `${pct}%` : 'Off'}
              </span>
              <div className="relative w-full flex-1 overflow-hidden rounded-lg bg-surface-muted">
                <div
                  className={clsx(
                    'absolute inset-x-0 bottom-0 origin-bottom rounded-lg animate-grow-y transition-opacity',
                    i === 0 ? 'bg-brand-accent' : 'bg-brand',
                    hover !== null && hover !== i && 'opacity-45',
                  )}
                  style={{ height: `${pct}%`, animationDelay: `${i * 60}ms` }}
                />
              </div>
              <span
                className={clsx('text-[11px] font-medium', i === 0 ? 'text-ink' : 'text-ink-muted')}
              >
                {i === 0 ? 'Today' : WEEKDAY_SHORT[new Date(`${day.date}T12:00:00Z`).getUTCDay()]}
              </span>
            </div>
          );
        })}
      </div>
      {data.staff.length > 1 ? (
        <ul className="mt-6 flex flex-col gap-3.5 border-t border-line pt-5">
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
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted">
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

/** One colour, light to dark, for how busy each hour is. */
const SHADES = [
  'var(--surface-muted)',
  'color-mix(in oklab, var(--brand, #1f5a48) 18%, var(--surface))',
  'color-mix(in oklab, var(--brand, #1f5a48) 40%, var(--surface))',
  'color-mix(in oklab, var(--brand, #1f5a48) 68%, var(--surface))',
  'var(--brand, #1f5a48)',
];

/** Visits by weekday and hour over the last 90 days, with the hovered cell spelled out. */
export const Heatmap = ({ cells }: { cells: Insights['heatmap'] }) => {
  const business = useBusiness();
  const [hover, setHover] = useState<{ weekday: number; hour: number; n: number } | null>(null);
  const hours = cells.map((c) => c.hour);
  const first = cells.length ? Math.min(9, ...hours) : 9;
  const last = cells.length ? Math.max(18, ...hours) : 18;
  const range = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const lookup = new Map(cells.map((c) => [`${c.weekday}:${c.hour}`, c.visits]));
  const max = Math.max(1, ...cells.map((c) => c.visits));
  const busiest = [...cells].sort((a, b) => b.visits - a.visits)[0];
  const level = (n: number) => (n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4)));
  const describe = (weekday: number, hour: number, n: number) =>
    `${WEEKDAY_SHORT[weekday]} ${hourLabel(hour, business.country)}: ${n} ${n === 1 ? 'visit' : 'visits'}`;

  return (
    <Panel
      title="Busiest times"
      subtitle={
        hover
          ? describe(hover.weekday, hover.hour, hover.n)
          : busiest
            ? `Last 90 days. Busiest: ${WEEKDAY_SHORT[busiest.weekday]} around ${hourLabel(busiest.hour, business.country)}`
            : 'Last 90 days'
      }
    >
      {cells.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl bg-canvas px-6 py-12 text-center text-sm text-ink-muted">
          Your busiest hours appear here once visits start coming in.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div
            className="grid min-w-[520px] gap-1.5"
            style={{ gridTemplateColumns: `36px repeat(${range.length}, minmax(0, 1fr))` }}
            onMouseLeave={() => setHover(null)}
          >
            <span />
            {range.map((h) => (
              <span key={h} className="text-center text-[10px] text-ink-faint">
                {h % 2 === 1 ? '' : hourLabel(h, business.country)}
              </span>
            ))}
            {WEEK_ORDER.map((weekday) => (
              <Fragment key={weekday}>
                <span className="self-center text-xs font-medium text-ink-muted">
                  {WEEKDAY_SHORT[weekday]}
                </span>
                {range.map((hour) => {
                  const n = lookup.get(`${weekday}:${hour}`) ?? 0;
                  const on = hover?.weekday === weekday && hover.hour === hour;
                  return (
                    <span
                      key={hour}
                      onMouseEnter={() => setHover({ weekday, hour, n })}
                      aria-label={describe(weekday, hour, n)}
                      className={clsx(
                        'h-7 rounded-md transition-shadow',
                        on && 'shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--ink)]',
                      )}
                      style={{ background: SHADES[level(n)] }}
                    />
                  );
                })}
              </Fragment>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-end gap-1.5 text-[11px] text-ink-faint">
            Quiet
            {SHADES.map((c) => (
              <span key={c} className="h-3 w-5 rounded-[4px]" style={{ background: c }} />
            ))}
            Busy
          </div>
        </div>
      )}
    </Panel>
  );
};

/** Suggestions worked out from the numbers, each with a button that does it. */
export const Tips = ({ tips }: { tips: Insights['tips'] }) => (
  <section>
    <h2 className="mb-4 flex items-center gap-2.5 font-display text-xl font-bold text-ink">
      <span className="grid size-8 place-items-center rounded-lg bg-brand-accent text-on-accent">
        <Lightbulb className="size-4" />
      </span>
      Ideas for you
    </h2>
    {tips.length === 0 ? (
      <p className="rounded-[var(--radius-card)] bg-surface p-5 text-sm text-ink-muted ring-1 ring-line">
        Things look healthy. New ideas show up here as your numbers change.
      </p>
    ) : (
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {tips.map((tip) => (
          <li
            key={tip.kind}
            className="flex flex-col rounded-[var(--radius-card)] bg-surface p-5 ring-1 ring-line"
          >
            <p className="font-semibold text-ink">{tip.title}</p>
            <p className="mt-1.5 flex-1 text-sm text-ink-muted">{tip.body}</p>
            <Link
              to={tip.action.to}
              className="mt-4 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-brand-ink hover:underline"
            >
              {tip.action.label} <ArrowRight className="size-4" />
            </Link>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/** The top spenders of the last year, with a nudge for clients who have not been back. */
export const TopClients = ({ data }: { data: Insights['clients'] }) => {
  const business = useBusiness();
  const money = (minor: number) => wholeMoney(minor, business.currency);
  const best = Math.max(1, ...data.top.map((c) => c.spentMinor));
  return (
    <Panel
      title="Best clients"
      subtitle={
        data.returningShare === null
          ? 'By spend, last 12 months'
          : `${data.returningShare}% of recent visits were returning clients`
      }
    >
      {data.top.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl bg-canvas px-6 py-12 text-center text-sm text-ink-muted">
          Your regulars show up here after a few visits.
        </div>
      ) : (
        <ol className="flex flex-col gap-4">
          {data.top.map((c) => (
            <li key={c.clientId} className="flex items-center gap-3">
              <Avatar name={c.name} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <Link
                    to={`/clients?open=${c.clientId}`}
                    className="truncate text-sm font-medium text-ink hover:text-brand-ink"
                  >
                    {c.name}
                  </Link>
                  <span className="num text-sm font-semibold text-ink">{money(c.spentMinor)}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className="h-full origin-left rounded-full bg-brand animate-grow-x"
                    style={{ width: `${(c.spentMinor / best) * 100}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-ink-faint">
                  {c.visits} {c.visits === 1 ? 'visit' : 'visits'}, last on{' '}
                  {formatShortDate(c.lastVisit, business.country)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      {data.dueBack > 0 ? (
        <Link
          to="/campaigns"
          className="mt-auto flex items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm text-ink transition hover:ring-1 hover:ring-brand-accent [&:not(:first-child)]:mt-6"
        >
          <span>
            <span className="font-semibold">{data.dueBack}</span> clients haven’t been back in 2
            months. Invite them back
          </span>
          <ArrowRight className="size-4 shrink-0" />
        </Link>
      ) : null}
    </Panel>
  );
};
