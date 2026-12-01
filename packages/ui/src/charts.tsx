import clsx from 'clsx';
import { useId, useMemo, useState, type ReactNode } from 'react';

/**
 * Small, dependency-free charts drawn with SVG and CSS. Every chart animates in once, shows
 * a tooltip on hover or focus, and keeps text in the ink colours (never the series colour).
 *
 * Categorical colours come from the platform palette in a fixed order. Sky and slate are
 * light on white, so every multi-colour chart is paired with a labelled legend.
 */
/** Follow each business's own colours (set at runtime), then warm neutrals. Never near-black. */
export const seriesColours = [
  'var(--brand, #1f5a48)',
  'var(--brand-accent, #d8bf8f)',
  'color-mix(in oklab, var(--brand, #1f5a48) 50%, #ffffff)',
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

const niceMax = (max: number): number => {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= max / 1) ?? 10;
  return step * power;
};

const Tooltip = ({ children, x }: { children: ReactNode; x: number }) => (
  <div
    role="tooltip"
    className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-navy px-3 py-2 text-xs whitespace-nowrap text-white shadow-[var(--shadow-pop)] animate-pop"
    style={{ left: `${x}%` }}
  >
    {children}
  </div>
);

/**
 * Vertical bars for one measure over time. `emphasis` marks one bar (usually today) in navy,
 * with its own label, so it stands out without a second colour meaning anything else.
 */
export const BarChart = ({
  data,
  format = (n) => String(n),
  height = 200,
  emphasis,
  ariaLabel,
  tickEvery,
}: {
  data: Point[];
  format?: (n: number) => string;
  height?: number;
  emphasis?: number;
  ariaLabel: string;
  /** Show every nth label under the bars. Defaults to about six labels. */
  tickEvery?: number;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const every = tickEvery ?? Math.max(1, Math.ceil(data.length / 6));
  const gap = data.length > 40 ? 1 : data.length > 20 ? 2 : 4;

  return (
    <div className="relative" role="img" aria-label={ariaLabel}>
      <div className="relative" style={{ height }}>
        {[0, 0.5, 1].map((f) => (
          <div
            key={f}
            className="absolute inset-x-0 flex items-center gap-2"
            style={{ bottom: `${f * 100}%` }}
          >
            <span className="w-full border-t border-dashed border-line" />
            <span className="num shrink-0 translate-y-[-50%] text-[11px] text-ink-faint">
              {f === 0 ? '' : format(top * f)}
            </span>
          </div>
        ))}
        <div
          className="absolute inset-0 right-12 flex items-end"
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
                    'block w-full origin-bottom rounded-t-[4px] animate-grow-y transition-colors',
                    strong ? 'bg-brand-accent' : 'bg-brand',
                    hover !== null && hover !== i && 'opacity-45',
                  )}
                  style={{
                    height: `${Math.max(d.value > 0 ? 1.5 : 0, h)}%`,
                    animationDelay: `${Math.min(i * 22, 600)}ms`,
                  }}
                />
                {d.value === 0 ? (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] rounded bg-line" />
                ) : null}
              </button>
            );
          })}
          {hover !== null && data[hover] ? (
            <Tooltip x={((hover + 0.5) / data.length) * 100}>
              <p className="font-semibold">{data[hover].label}</p>
              <p className="num text-sm text-sky">{format(data[hover].value)}</p>
              {data[hover].note ? <p className="text-white/70">{data[hover].note}</p> : null}
            </Tooltip>
          ) : null}
        </div>
      </div>
      <div className="mt-2 mr-12 flex text-[11px] text-ink-faint">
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

/** A line with a soft area underneath, drawn in on load, with a hover crosshair. */
export const AreaChart = ({
  data,
  format = (n) => String(n),
  height = 200,
  ariaLabel,
}: {
  data: Point[];
  format?: (n: number) => string;
  height?: number;
  ariaLabel: string;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const W = 600;
  const H = 200;
  const pts = data.map((d, i) => [
    data.length === 1 ? W / 2 : (i / (data.length - 1)) * W,
    H - (d.value / top) * (H - 8) - 4,
  ]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x?.toFixed(1)},${y?.toFixed(1)}`).join('');
  const area = `${line}L${W},${H}L0,${H}Z`;
  const point = hover !== null ? pts[hover] : undefined;

  return (
    <div>
      <div className="relative mr-12" role="img" aria-label={ariaLabel} style={{ height }}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <span
            key={f}
            className="num absolute -right-12 w-11 -translate-y-1/2 text-right text-[11px] text-ink-faint"
            style={{ top: `${(1 - f) * 100}%` }}
          >
            {f === 0.5 || f === 1 ? format(top * f) : ''}
          </span>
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
          {[0, 0.25, 0.5, 0.75].map((f) => (
            <line
              key={f}
              x1="0"
              x2={W}
              y1={H * f}
              y2={H * f}
              stroke="var(--line)"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={area} fill="var(--color-brand)" opacity="0.1" className="animate-reveal" />
          <path
            d={line}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            className="animate-reveal"
          />
          {point ? (
            <line
              x1={point[0]}
              x2={point[0]}
              y1="0"
              y2={H}
              stroke="var(--ink-faint)"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        {point && hover !== null && data[hover] ? (
          <>
            <span
              className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-brand"
              style={{
                left: `${((point[0] ?? 0) / W) * 100}%`,
                top: `${((point[1] ?? 0) / H) * 100}%`,
              }}
            />
            <Tooltip x={((point[0] ?? 0) / W) * 100}>
              <p className="font-semibold">{data[hover].label}</p>
              <p className="num text-sm text-sky">{format(data[hover].value)}</p>
              {data[hover].note ? <p className="text-white/70">{data[hover].note}</p> : null}
            </Tooltip>
          </>
        ) : null}
      </div>
      <div className="mt-2 mr-12 flex justify-between text-[11px] text-ink-faint">
        {[0, Math.floor((data.length - 1) / 2), data.length - 1]
          .filter((v, idx, all) => all.indexOf(v) === idx && data[v])
          .map((v) => (
            <span key={v}>{data[v]?.label}</span>
          ))}
      </div>
    </div>
  );
};

/** A tiny trend line for a stat tile. No axes; the tile's number is the headline. */
export const Sparkline = ({
  values,
  className,
  colour = 'currentColor',
}: {
  values: number[];
  className?: string;
  colour?: string;
}) => {
  const W = 100;
  const H = 32;
  const max = Math.max(1, ...values);
  const d = values
    .map((v, i) => {
      const x = values.length === 1 ? W : (i / (values.length - 1)) * W;
      const y = H - (v / max) * (H - 4) - 2;
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join('');
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={clsx('h-8 w-24 overflow-visible', className)}
      aria-hidden
    >
      <path
        d={d}
        fill="none"
        stroke={colour}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className="animate-reveal"
      />
    </svg>
  );
};

/**
 * Share of a whole as a ring, with a legend that names every slice and its value, so the
 * colours never carry meaning on their own. More than four slices fold into "Other".
 */
export const Donut = ({
  data,
  format = (n) => String(n),
  centre,
  centreLabel,
  ariaLabel,
}: {
  data: Point[];
  format?: (n: number) => string;
  centre: ReactNode;
  centreLabel: string;
  ariaLabel: string;
}) => {
  const id = useId();
  const slices = useMemo(() => {
    const sorted = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    if (sorted.length <= 5) return sorted;
    const rest = sorted.slice(4).reduce((sum, d) => sum + d.value, 0);
    return [...sorted.slice(0, 4), { label: 'Other', value: rest }];
  }, [data]);
  const total = slices.reduce((sum, d) => sum + d.value, 0);
  const R = 42;
  const C = 2 * Math.PI * R;
  const gap = slices.length > 1 ? 2.2 : 0;
  let offset = 0;

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-5 @sm:flex-row">
        <div className="relative size-40 shrink-0" role="img" aria-label={ariaLabel}>
          <svg viewBox="0 0 100 100" className="size-full -rotate-90">
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke="var(--surface-muted)"
              strokeWidth="12"
            />
            {slices.map((s, i) => {
              const length = (s.value / (total || 1)) * C;
              const dash = Math.max(0, length - gap);
              const el = (
                <circle
                  key={`${id}-${s.label}`}
                  cx="50"
                  cy="50"
                  r={R}
                  fill="none"
                  strokeWidth="12"
                  strokeDasharray={`${dash} ${C - dash}`}
                  strokeDashoffset={-offset}
                  style={{
                    stroke: seriesColours[i],
                    animation: `fade 600ms ${150 + i * 120}ms both`,
                  }}
                />
              );
              offset += length;
              return el;
            })}
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <div className="text-2xl font-bold text-ink">{centre}</div>
              <div className="text-[11px] text-ink-faint">{centreLabel}</div>
            </div>
          </div>
        </div>
        <ul className="flex w-full min-w-0 flex-col gap-2.5">
          {slices.map((s, i) => (
            <li key={s.label} className="flex items-center gap-3 text-sm">
              <span
                aria-hidden
                className="size-3 shrink-0 rounded-[4px]"
                style={{ background: seriesColours[i] }}
              />
              <span className="min-w-0 flex-1 truncate text-ink">{s.label}</span>
              <span className="num shrink-0 font-semibold text-ink">{format(s.value)}</span>
              <span className="num w-10 shrink-0 text-right text-xs text-ink-faint">
                {total ? Math.round((s.value / total) * 100) : 0}%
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
          <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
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
