import clsx from 'clsx';
import { useId, useMemo, useState, type ReactNode } from 'react';

/**
 * Small, dependency-free charts drawn with SVG and CSS. Every chart animates in once, shows
 * a light tooltip on hover or focus, and keeps text in the ink colours (never the series colour).
 *
 * Lines are smooth (monotone, so they never overshoot the data), fills are one solid tint of
 * the business's own colour (no gradients), grids are quiet and axes carry few labels.
 */
/** Follow each business's own colours (set at runtime), then warm neutrals. Never near-black. */
export const seriesColours = [
  'var(--brand, #1f5a48)',
  'var(--brand-accent, #d8bf8f)',
  'color-mix(in oklab, var(--brand, #1f5a48) 45%, #ffffff)',
  '#8b8174',
  '#d9d1c3',
] as const;

export interface Point {
  /** Shown under the bar or in the tooltip. */
  label: string;
  value: number;
  /** Extra tooltip line, e.g. "12 bookings". */
  note?: string;
}

/** A round axis top: 1, 2, 2.5, 5 or 10 times a power of ten, at or above the max. */
export const niceMax = (max: number): number => {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= max) ?? 10;
  return step * power;
};

/**
 * A smooth path through the points that never overshoots them (monotone cubic,
 * Fritsch-Carlson), so a quiet day never dips below zero on the chart.
 */
export const smoothPath = (pts: [number, number][]): string => {
  const f = (v: number) => v.toFixed(1);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const n = pts.length;
  if (n === 0) return '';
  const at = (list: number[], i: number) => list[i] ?? 0;
  if (n === 1) return `M${f(at(xs, 0))},${f(at(ys, 0))}`;
  const dx = xs.slice(1).map((x, i) => x - at(xs, i) || 1);
  const slope = ys.slice(1).map((y, i) => (y - at(ys, i)) / at(dx, i));
  const m = xs.map((_, i) => {
    if (i === 0) return at(slope, 0);
    if (i === n - 1) return at(slope, n - 2);
    const a = at(slope, i - 1);
    const b = at(slope, i);
    const h0 = at(dx, i - 1);
    const h1 = at(dx, i);
    return a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
  });
  let d = `M${f(at(xs, 0))},${f(at(ys, 0))}`;
  for (let i = 0; i < n - 1; i++) {
    const h = at(dx, i) / 3;
    d += `C${f(at(xs, i) + h)},${f(at(ys, i) + at(m, i) * h)} ${f(at(xs, i + 1) - h)},${f(at(ys, i + 1) - at(m, i + 1) * h)} ${f(at(xs, i + 1))},${f(at(ys, i + 1))}`;
  }
  return d;
};

/** A light card that floats above the hovered point, kept inside the chart's edges. */
export const ChartTooltip = ({
  children,
  x,
  y,
}: {
  children: ReactNode;
  x: number;
  y?: number;
}) => (
  <div
    role="tooltip"
    className="pointer-events-none absolute z-20 min-w-32 rounded-xl bg-surface px-3.5 py-2.5 text-xs whitespace-nowrap text-ink shadow-[0_18px_40px_-18px_rgb(27_26_31/0.35)] ring-1 ring-line animate-pop"
    style={{
      left: `${x}%`,
      top: y === undefined ? -8 : `${y}%`,
      transform: `translate(${x < 18 ? '-8%' : x > 82 ? '-92%' : '-50%'}, calc(-100% - 10px))`,
    }}
  >
    {children}
  </div>
);

const TipRow = ({
  colour,
  label,
  value,
}: {
  colour?: string;
  label: ReactNode;
  value: ReactNode;
}) => (
  <p className="mt-1 flex items-center gap-2">
    {colour ? (
      <span className="size-2 shrink-0 rounded-full" style={{ background: colour }} />
    ) : null}
    <span className="flex-1 text-ink-muted">{label}</span>
    <span className="num ml-3 text-[13px] font-semibold text-ink">{value}</span>
  </p>
);

/** A centred note over an empty plot, so a chart with no data never looks broken. */
const EmptyNote = ({ children }: { children: ReactNode }) => (
  <div className="pointer-events-none absolute inset-0 grid place-items-center">
    <p className="rounded-full bg-surface px-4 py-2 text-sm text-ink-muted ring-1 ring-line">
      {children}
    </p>
  </div>
);

/**
 * Vertical bars for one measure over time. `emphasis` marks one bar (usually today) in the
 * accent colour, with its own label, so it stands out without a second colour meaning anything else.
 */
export const BarChart = ({
  data,
  format = (n) => String(n),
  height = 200,
  emphasis,
  ariaLabel,
  tickEvery,
  emptyText,
}: {
  data: Point[];
  format?: (n: number) => string;
  height?: number;
  emphasis?: number;
  ariaLabel: string;
  /** Show every nth label under the bars. Defaults to about six labels. */
  tickEvery?: number;
  /** Shown over the plot when every value is zero. */
  emptyText?: string;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const every = tickEvery ?? Math.max(1, Math.ceil(data.length / 6));
  const gap = data.length > 40 ? 2 : data.length > 20 ? 3 : 6;
  const empty = data.every((d) => d.value === 0);

  return (
    <div className="relative" role="img" aria-label={ariaLabel}>
      <div className="relative ml-11" style={{ height }}>
        {[0, 0.5, 1].map((f) => (
          <div
            key={f}
            className="absolute inset-x-0 flex items-center"
            style={{ bottom: `${f * 100}%` }}
          >
            <span className="num absolute -left-11 w-9 translate-y-[-1px] text-right text-[11px] text-ink-faint">
              {empty && f > 0 ? '' : format(top * f)}
            </span>
            <span className={clsx('w-full border-t', f === 0 ? 'border-line' : 'border-line/60')} />
          </div>
        ))}
        <div
          className="absolute inset-0 flex items-end"
          style={{ gap }}
          onMouseLeave={() => setHover(null)}
        >
          {data.map((d, i) => {
            const h = (d.value / top) * 100;
            const strong = i === emphasis;
            return (
              <button
                key={`${d.label}-${i}`}
                type="button"
                className="group relative flex h-full min-w-0 flex-1 items-end focus:outline-none"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                aria-label={`${d.label}: ${format(d.value)}${d.note ? `, ${d.note}` : ''}`}
              >
                <span
                  className={clsx(
                    'absolute inset-x-0 inset-y-0 rounded-md bg-surface-muted/0 transition-colors',
                    hover === i && 'bg-surface-muted/70',
                  )}
                />
                <span
                  className={clsx(
                    'relative block w-full origin-bottom rounded-t-[4px] animate-grow-y transition-opacity',
                    strong ? 'bg-brand-accent' : 'bg-brand',
                    hover !== null && hover !== i && 'opacity-40',
                  )}
                  style={{
                    height: `${Math.max(d.value > 0 ? 2 : 0, h)}%`,
                    animationDelay: `${Math.min(i * 22, 600)}ms`,
                  }}
                />
              </button>
            );
          })}
          {hover !== null && data[hover] ? (
            <ChartTooltip x={((hover + 0.5) / data.length) * 100}>
              <p className="font-semibold text-ink">{data[hover].label}</p>
              <TipRow
                colour={
                  hover === emphasis ? 'var(--brand-accent, #d8bf8f)' : 'var(--brand, #1f5a48)'
                }
                label={data[hover].note ?? 'Value'}
                value={format(data[hover].value)}
              />
            </ChartTooltip>
          ) : null}
        </div>
        {empty && emptyText ? <EmptyNote>{emptyText}</EmptyNote> : null}
      </div>
      <div className="mt-2.5 ml-11 flex text-[11px] text-ink-faint">
        {data.map((d, i) => (
          <span key={`${d.label}-${i}`} className="min-w-0 flex-1 overflow-visible text-center">
            {(i % every === 0 &&
              (emphasis === undefined || Math.abs(i - emphasis) >= Math.ceil(every / 2) + 1)) ||
            i === emphasis ? (
              <span
                className={clsx('whitespace-nowrap', i === emphasis && 'font-semibold text-ink')}
              >
                {d.label}
              </span>
            ) : null}
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * A smooth line with one solid, light tint underneath, drawn in on load, with a hover guide,
 * a ringed dot and a light tooltip. `compare` adds a dashed line for an earlier period on the
 * same axis (same measure, so one scale), named in the tooltip and the legend.
 */
export const AreaChart = ({
  data,
  format = (n) => String(n),
  axisFormat,
  height = 220,
  ariaLabel,
  seriesLabel = 'Value',
  compare,
  emptyText,
}: {
  data: Point[];
  format?: (n: number) => string;
  /** A shorter format for the axis, e.g. "£1.2k". Defaults to `format`. */
  axisFormat?: (n: number) => string;
  height?: number;
  ariaLabel: string;
  seriesLabel?: string;
  compare?: { label: string; values: number[] };
  emptyText?: string;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const axis = axisFormat ?? format;
  const top = niceMax(Math.max(0, ...data.map((d) => d.value), ...(compare?.values ?? [])));
  const empty = data.every((d) => d.value === 0) && !(compare?.values.some((v) => v > 0) ?? false);
  const W = 600;
  const H = 220;
  const xOf = (i: number, n: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const yOf = (v: number) => H - (v / top) * (H - 10);
  const pts = data.map((d, i): [number, number] => [xOf(i, data.length), yOf(d.value)]);
  const line = smoothPath(pts);
  const area = pts.length ? `${line}L${W},${H}L${pts[0]?.[0] ?? 0},${H}Z` : '';
  const comparePath = compare
    ? smoothPath(
        compare.values
          .slice(0, data.length)
          .map((v, i): [number, number] => [xOf(i, data.length), yOf(v)]),
      )
    : '';
  const point = hover !== null ? pts[hover] : undefined;
  const ticks = Math.min(6, data.length);
  const tickIdx = [
    ...new Set(
      Array.from({ length: ticks }, (_, k) =>
        Math.round((k * (data.length - 1)) / Math.max(1, ticks - 1)),
      ),
    ),
  ];

  return (
    <div>
      {compare ? (
        <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-4 rounded bg-brand" /> {seriesLabel}
          </span>
          <span className="flex items-center gap-2">
            <span className="w-4 border-t-2 border-dashed border-ink-faint" /> {compare.label}
          </span>
        </div>
      ) : null}
      <div className="relative ml-12" role="img" aria-label={ariaLabel} style={{ height }}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <div
            key={f}
            className="absolute inset-x-0"
            style={{ top: `${(1 - f) * (1 - 10 / H) * 100 + (10 / H) * 100}%` }}
          >
            <span
              className={clsx(
                'absolute inset-x-0 border-t',
                f === 0 ? 'border-line' : 'border-line/55',
              )}
            />
            <span className="num absolute -left-12 w-10 -translate-y-1/2 text-right text-[11px] text-ink-faint">
              {empty || f === 0.25 || f === 0.75 ? '' : axis(top * f)}
            </span>
          </div>
        ))}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - box.left) / box.width) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, i)));
          }}
        >
          {comparePath ? (
            <path
              d={comparePath}
              fill="none"
              stroke="var(--ink-faint)"
              strokeWidth="1.75"
              strokeDasharray="5 5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              opacity="0.75"
              className="animate-[fade_900ms_400ms_both]"
            />
          ) : null}
          {empty ? null : (
            <>
              <path
                d={area}
                fill="var(--brand, #1f5a48)"
                fillOpacity="0.11"
                className="animate-[fade_1200ms_500ms_both]"
              />
              <path
                d={line}
                fill="none"
                stroke="var(--brand, #1f5a48)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="animate-reveal"
              />
            </>
          )}
          {point ? (
            <line
              x1={point[0]}
              x2={point[0]}
              y1="0"
              y2={H}
              stroke="var(--ink-faint)"
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        {point && hover !== null && data[hover] ? (
          <>
            {compare?.values[hover] !== undefined ? (
              <span
                className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink-faint"
                style={{
                  left: `${((point[0] ?? 0) / W) * 100}%`,
                  top: `${(yOf(compare.values[hover] ?? 0) / H) * 100}%`,
                }}
              />
            ) : null}
            <span
              className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-surface bg-brand shadow-[0_0_0_1px_var(--line)]"
              style={{
                left: `${((point[0] ?? 0) / W) * 100}%`,
                top: `${((point[1] ?? 0) / H) * 100}%`,
              }}
            />
            <ChartTooltip x={((point[0] ?? 0) / W) * 100}>
              <p className="font-semibold text-ink">{data[hover].label}</p>
              <TipRow
                colour="var(--brand, #1f5a48)"
                label={seriesLabel}
                value={format(data[hover].value)}
              />
              {compare && compare.values[hover] !== undefined ? (
                <TipRow
                  colour="var(--ink-faint)"
                  label={compare.label}
                  value={format(compare.values[hover] ?? 0)}
                />
              ) : null}
              {data[hover].note ? <p className="mt-1 text-ink-faint">{data[hover].note}</p> : null}
            </ChartTooltip>
          </>
        ) : null}
        {hover === null && !empty && pts.length > 1 ? (
          <span
            className="pointer-events-none absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center animate-[fade_500ms_1500ms_both]"
            style={{
              left: `${((pts.at(-1)?.[0] ?? 0) / W) * 100}%`,
              top: `${((pts.at(-1)?.[1] ?? 0) / H) * 100}%`,
            }}
          >
            <span
              className="absolute size-3.5 rounded-full bg-brand"
              style={{ animation: 'ping-soft 2.4s ease-out infinite' }}
            />
            <span className="relative size-3.5 rounded-full border-[3px] border-surface bg-brand shadow-[0_0_0_1px_var(--line)]" />
          </span>
        ) : null}
        {empty && emptyText ? <EmptyNote>{emptyText}</EmptyNote> : null}
      </div>
      <div className="relative mt-2.5 ml-12 h-4 text-[11px] text-ink-faint">
        {tickIdx.map((i) => {
          const x = data.length <= 1 ? 50 : (i / (data.length - 1)) * 100;
          return (
            <span
              key={i}
              className="absolute whitespace-nowrap"
              style={{
                left: `${x}%`,
                transform: `translateX(${i === 0 ? '0' : i === data.length - 1 ? '-100%' : '-50%'})`,
              }}
            >
              {data[i]?.label}
            </span>
          );
        })}
      </div>
    </div>
  );
};

/** A tiny smooth trend for a stat tile, with a light tint and a dot on the latest value. */
export const Sparkline = ({
  values,
  className,
  colour = 'currentColor',
}: {
  values: number[];
  className?: string;
  colour?: string;
}) => {
  const W = 120;
  const H = 36;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i): [number, number] => [
    values.length === 1 ? W : (i / (values.length - 1)) * W,
    H - (v / max) * (H - 6) - 3,
  ]);
  const d = smoothPath(pts);
  const last = pts.at(-1);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={clsx('h-9 w-28 overflow-visible', className)}
      style={{ color: colour }}
      aria-hidden
    >
      {pts.length > 1 ? (
        <path
          d={`${d}L${W},${H}L0,${H}Z`}
          fill="currentColor"
          fillOpacity="0.12"
          className="animate-reveal"
        />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className="animate-reveal"
      />
      {last ? (
        <circle
          cx={last[0]}
          cy={last[1]}
          r="3"
          fill="currentColor"
          stroke="var(--surface)"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
};

/**
 * Share of a whole as a ring of rounded segments with small gaps, swept in on load, with the
 * percentage called out beside each bigger segment and a legend that names every slice, so the
 * colours never carry meaning on their own. More than five slices fold into "Other".
 * Hovering a slice or its legend row lifts it and shows it in the centre.
 */
export const Donut = ({
  data,
  format = (n) => String(n),
  centre,
  centreLabel,
  ariaLabel,
  emptyText = 'Nothing to show yet',
  callouts = true,
}: {
  data: Point[];
  format?: (n: number) => string;
  centre: ReactNode;
  centreLabel: string;
  ariaLabel: string;
  emptyText?: string;
  callouts?: boolean;
}) => {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const slices = useMemo(() => {
    const sorted = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    if (sorted.length <= 5) return sorted;
    const rest = sorted.slice(4).reduce((sum, d) => sum + d.value, 0);
    return [...sorted.slice(0, 4), { label: 'Other', value: rest }];
  }, [data]);
  const total = slices.reduce((sum, d) => sum + d.value, 0);
  const R = 38;
  const STROKE = 11;
  const C = 2 * Math.PI * R;
  // Rounded ends reach half a stroke past each end, so leave room for them plus a gap.
  const gap = slices.length > 1 ? STROKE + 3.2 : 0;
  let offset = 0;
  const active = hover !== null ? slices[hover] : undefined;
  const pct = (v: number) => Math.round((v / (total || 1)) * 100);

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-6 @sm:flex-row">
        <div
          className="relative size-52 shrink-0"
          role="img"
          aria-label={ariaLabel}
          onMouseLeave={() => setHover(null)}
        >
          <svg viewBox="-14 -14 128 128" className="size-full overflow-visible">
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke="var(--surface-muted)"
              strokeWidth={STROKE}
              opacity="0.6"
            />
            <g transform="rotate(-90 50 50)">
              {slices.map((s, i) => {
                const length = (s.value / (total || 1)) * C;
                const dash = Math.max(0.01, length - gap);
                const start = offset + (slices.length > 1 ? gap / 2 : 0);
                const el = (
                  <circle
                    key={`${id}-${s.label}`}
                    cx="50"
                    cy="50"
                    r={R}
                    fill="none"
                    strokeWidth={hover === i ? STROKE + 4 : STROKE}
                    strokeLinecap={slices.length > 1 ? 'round' : 'butt'}
                    strokeDasharray={`${dash} ${C - dash}`}
                    strokeDashoffset={-start}
                    onMouseEnter={() => setHover(i)}
                    className="cursor-pointer transition-[stroke-width,opacity] duration-200"
                    style={{
                      stroke: seriesColours[i],
                      opacity: hover !== null && hover !== i ? 0.35 : 1,
                      animation: `ring-in 1100ms var(--ease-out-quint) ${120 + i * 140}ms both`,
                    }}
                  />
                );
                offset += length;
                return el;
              })}
            </g>
            {callouts && total > 0
              ? (() => {
                  let acc = 0;
                  return slices.map((s, i) => {
                    const mid = acc + s.value / 2;
                    acc += s.value;
                    if (s.value / total < 0.06) return null;
                    const a = (mid / total) * Math.PI * 2 - Math.PI / 2;
                    const x = 50 + (R + STROKE / 2 + 9) * Math.cos(a);
                    const y = 50 + (R + STROKE / 2 + 9) * Math.sin(a);
                    return (
                      <text
                        key={`${id}-t-${s.label}`}
                        x={x}
                        y={y}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="num fill-ink-muted text-[7px] font-semibold"
                        style={{ animation: `fade 500ms ${700 + i * 140}ms both` }}
                      >
                        {pct(s.value)}%
                      </text>
                    );
                  });
                })()
              : null}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-items-center px-10 text-center">
            {total === 0 ? (
              <p className="text-xs text-ink-faint">{emptyText}</p>
            ) : (
              <div className="min-w-0">
                <div className="num text-[24px] leading-none font-bold text-ink">
                  {active ? format(active.value) : centre}
                </div>
                <div className="mt-1.5 truncate text-[11px] text-ink-faint">
                  {active ? active.label : centreLabel}
                </div>
              </div>
            )}
          </div>
        </div>
        <ul className="flex w-full min-w-0 flex-col gap-1" onMouseLeave={() => setHover(null)}>
          {slices.map((s, i) => (
            <li
              key={s.label}
              onMouseEnter={() => setHover(i)}
              className={clsx(
                'flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm transition-colors',
                hover === i && 'bg-surface-muted/70',
              )}
            >
              <span
                aria-hidden
                className="h-2.5 w-4 shrink-0 rounded-full"
                style={{ background: seriesColours[i] }}
              />
              <span className="min-w-0 flex-1 truncate text-ink">{s.label}</span>
              <span className="num shrink-0 font-semibold text-ink">{format(s.value)}</span>
              <span className="num w-10 shrink-0 text-right text-xs text-ink-faint">
                {pct(s.value)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

/** Ranked horizontal bars, e.g. busiest services. Labels and values sit above each bar. */
export const RankBars = ({
  rows,
  format = (n) => String(n),
}: {
  rows: { key: string; label: ReactNode; value: number; detail?: string }[];
  format?: (n: number) => string;
}) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((row, i) => (
        <li key={row.key}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate font-medium text-ink">{row.label}</span>
            <span className="shrink-0 text-ink-muted">
              <span className="num font-semibold text-ink">{format(row.value)}</span>
              {row.detail ? (
                <span className="ml-2 text-xs text-ink-faint">{row.detail}</span>
              ) : null}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full origin-left rounded-full bg-brand animate-grow-x"
              style={{ width: `${(row.value / max) * 100}%`, animationDelay: `${i * 80}ms` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
};
