import { Fragment, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import clsx from 'clsx';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarHeart,
  CalendarPlus,
  Clock4,
  Crown,
  Flame,
  Globe,
  HeartHandshake,
  Megaphone,
  Minus,
  UserRoundX,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Insights } from '@platform/contracts';
import { formatShortDate } from '@platform/sdk';
import {
  ArcGauge,
  Avatar,
  CountUp,
  GlassPanel,
  GroupedBars,
  IconChip,
  RingGauge,
  Sparkline,
} from '@platform/ui';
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
      {value === null ? 'New' : value > 999 ? '999%+' : `${Math.abs(value)}%`}
    </span>
  );
};

/**
 * One headline number on glass: a duotone icon, the label, the number counting up, how it
 * compares with the period before and a trend that draws in. The featured card is solid brand.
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
  icon: LucideIcon;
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
      'relative flex min-w-0 flex-col overflow-hidden rounded-[1.5rem] p-5 animate-rise sm:p-6',
      featured
        ? 'bg-brand text-on-brand shadow-[0_24px_50px_-28px_var(--brand,#1f5a48)]'
        : 'glass text-ink',
    )}
  >
    {featured ? (
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-on-brand/10"
      />
    ) : null}
    <div className="relative flex items-center gap-3">
      <IconChip icon={icon} tone={featured ? 'onBrand' : 'brand'} />
      <p className={clsx('text-sm font-medium', featured ? 'text-on-brand/85' : 'text-ink-muted')}>
        {label}
      </p>
    </div>
    <p className="num relative mt-5 truncate text-[2.25rem] leading-none font-bold tracking-tight 2xl:text-[2.5rem]">
      <CountUp value={value} format={format} />
    </p>
    <div className="relative mt-3">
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
        className="relative -mx-1 mt-auto h-12 w-[calc(100%+0.5rem)] pt-3"
        colour={
          featured
            ? 'color-mix(in oklab, #ffffff 88%, var(--brand, #1f5a48))'
            : 'var(--brand, #1f5a48)'
        }
      />
    ) : null}
  </div>
);

const hoursText = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

/** How full the next seven days are: an arc gauge, booked against free hours per day, per person. */
export const WeekAhead = ({ data }: { data: Insights['weekAhead'] }) => {
  const free = Math.max(0, data.openMinutes - data.bookedMinutes);
  return (
    <GlassPanel
      title="The week ahead"
      subtitle="Booked time against working hours"
      icon={CalendarHeart}
    >
      <ArcGauge
        value={data.fill}
        caption={`${hoursText(data.bookedMinutes)} booked, ${hoursText(free)} free`}
        label={`The next 7 days are ${data.fill ?? 0}% booked`}
      />
      <div className="mt-6">
        <GroupedBars
          ariaLabel="Booked and free hours per day"
          height={130}
          emphasis={0}
          series={[
            { label: 'Booked', colour: 'var(--brand, #1f5a48)' },
            { label: 'Free', colour: 'var(--brand-accent, #d8bf8f)' },
          ]}
          format={(m) => hoursText(Math.round(m))}
          groups={data.days.map((day, i) => ({
            label:
              i === 0
                ? 'Today'
                : (WEEKDAY_SHORT[new Date(`${day.date}T12:00:00Z`).getUTCDay()] ?? ''),
            values: [day.bookedMinutes, Math.max(0, day.openMinutes - day.bookedMinutes)],
          }))}
        />
      </div>
      {data.staff.length > 0 ? (
        <ul className="mt-6 grid grid-cols-2 gap-3 border-t border-line/70 pt-5">
          {data.staff.map((s) => (
            <li
              key={s.staffId}
              className="flex min-w-0 items-center gap-3 rounded-2xl bg-surface/60 p-3 ring-1 ring-line/60"
            >
              <RingGauge
                value={(s.fill ?? 0) / 100}
                size={52}
                stroke={9}
                label={`${s.name} is ${s.fill ?? 0}% booked`}
              >
                <span className="num text-[13px] font-bold text-ink">
                  {s.fill === null ? 'Off' : `${s.fill}%`}
                </span>
              </RingGauge>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{s.name}</p>
                <p className="text-xs text-ink-faint">booked</p>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </GlassPanel>
  );
};

const hourLabel = (hour: number, country: string) =>
  country === 'GB'
    ? `${String(hour).padStart(2, '0')}:00`
    : `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? 'am' : 'pm'}`;

/** One colour, light to dark, for how busy each hour is. */
const SHADES = [
  'color-mix(in oklab, var(--surface-muted) 70%, transparent)',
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
    <GlassPanel
      title="Busiest times"
      icon={Flame}
      subtitle={
        hover
          ? describe(hover.weekday, hover.hour, hover.n)
          : busiest
            ? `Last 90 days. Busiest: ${WEEKDAY_SHORT[busiest.weekday]} around ${hourLabel(busiest.hour, business.country)}`
            : 'Last 90 days'
      }
    >
      {cells.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl bg-surface/50 px-6 py-12 text-center text-sm text-ink-muted">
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
            {WEEK_ORDER.map((weekday, row) => (
              <Fragment key={weekday}>
                <span className="self-center text-xs font-medium text-ink-muted">
                  {WEEKDAY_SHORT[weekday]}
                </span>
                {range.map((hour, col) => {
                  const n = lookup.get(`${weekday}:${hour}`) ?? 0;
                  const on = hover?.weekday === weekday && hover.hour === hour;
                  return (
                    <span
                      key={hour}
                      onMouseEnter={() => setHover({ weekday, hour, n })}
                      aria-label={describe(weekday, hour, n)}
                      className={clsx(
                        'h-7 rounded-lg transition-[box-shadow,transform] animate-pop',
                        on && 'scale-110 shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--ink)]',
                      )}
                      style={{
                        background: SHADES[level(n)],
                        animationDelay: `${(row + col) * 22}ms`,
                      }}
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
    </GlassPanel>
  );
};

const tipIcons: Record<Insights['tips'][number]['kind'], LucideIcon> = {
  win_back: HeartHandshake,
  fill_week: CalendarPlus,
  quiet_time: Clock4,
  no_shows: UserRoundX,
  go_online: Globe,
  new_clients: Megaphone,
};

/** Suggestions worked out from the numbers, each with a button that does it. */
export const Tips = ({ tips }: { tips: Insights['tips'] }) =>
  tips.length === 0 ? null : (
    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {tips.map((tip, i) => (
        <li
          key={tip.kind}
          className="glass flex animate-rise flex-col rounded-[1.5rem] p-5"
          style={{ animationDelay: `${i * 90}ms` }}
        >
          <IconChip icon={tipIcons[tip.kind]} tone={i === 0 ? 'solid' : 'accent'} size="lg" />
          <p className="mt-4 font-semibold text-ink">{tip.title}</p>
          <p className="mt-1.5 flex-1 text-sm text-ink-muted">{tip.body}</p>
          <Link
            to={tip.action.to}
            className="mt-4 inline-flex items-center gap-1.5 self-start rounded-full bg-surface px-3.5 py-2 text-sm font-semibold text-ink ring-1 ring-line transition hover:ring-brand"
          >
            {tip.action.label} <ArrowRight className="size-4" />
          </Link>
        </li>
      ))}
    </ul>
  );

/** The top spenders of the last year as avatar rows with a quick action, plus a win-back nudge. */
export const TopClients = ({ data }: { data: Insights['clients'] }) => {
  const business = useBusiness();
  const money = (minor: number) => wholeMoney(minor, business.currency);
  return (
    <GlassPanel
      title="Best clients"
      icon={Crown}
      subtitle={
        data.returningShare === null
          ? 'By spend, last 12 months'
          : `${data.returningShare}% of recent visits were returning clients`
      }
      action={
        <Link
          to="/clients"
          className="flex items-center gap-1 text-sm font-semibold text-brand-ink hover:underline"
        >
          <Users className="size-4" /> All
        </Link>
      }
    >
      {data.top.length === 0 ? (
        <div className="grid flex-1 place-items-center rounded-2xl bg-surface/50 px-6 py-12 text-center text-sm text-ink-muted">
          Your regulars show up here after a few visits.
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {data.top.map((c, i) => (
            <li
              key={c.clientId}
              className="flex animate-rise items-center gap-3 rounded-2xl bg-surface/60 p-2.5 ring-1 ring-line/60"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <Avatar name={c.name} size="md" />
              <div className="min-w-0 flex-1">
                <Link
                  to={`/clients?open=${c.clientId}`}
                  className="block truncate text-sm font-semibold text-ink hover:text-brand-ink"
                >
                  {c.name}
                </Link>
                <p className="truncate text-xs text-ink-faint">
                  {c.visits} {c.visits === 1 ? 'visit' : 'visits'} · last{' '}
                  {formatShortDate(c.lastVisit, business.country)}
                </p>
              </div>
              <span className="num shrink-0 text-sm font-bold text-ink">{money(c.spentMinor)}</span>
              <Link
                to="/calendar"
                aria-label={`Book ${c.name}`}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-ink ring-1 ring-line transition hover:bg-brand hover:text-on-brand hover:ring-brand"
              >
                <CalendarPlus className="size-4" />
              </Link>
            </li>
          ))}
        </ol>
      )}
      {data.dueBack > 0 ? (
        <Link
          to="/campaigns"
          className="mt-4 flex items-center gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-ink transition hover:ring-1 hover:ring-brand-accent"
        >
          <IconChip icon={HeartHandshake} tone="accent" size="sm" />
          <span className="flex-1">
            <span className="font-semibold">{data.dueBack}</span> clients haven’t been back in 2
            months
          </span>
          <ArrowRight className="size-4 shrink-0" />
        </Link>
      ) : null}
    </GlassPanel>
  );
};
