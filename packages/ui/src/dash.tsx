import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * Pieces for the premium dashboards: the soft colour shapes behind frosted-glass cards,
 * duotone icon chips, ring and arc gauges and rounded grouped bars. All solid colours (the
 * glass blur gives the depth), all driven by the business's own brand colours, and every
 * animation is switched off for people who ask for reduced motion (see styles.css).
 */

/** Soft, slowly drifting colour shapes that frosted-glass cards blur. Sits behind the page. */
export const GlassBackdrop = ({ className }: { className?: string }) => {
  const accent = (n: number) =>
    `color-mix(in oklab, var(--brand-accent, #d8bf8f) ${n}%, var(--canvas))`;
  const brand = (n: number) => `color-mix(in oklab, var(--brand, #1f5a48) ${n}%, var(--canvas))`;
  const blobs = [
    { top: '2%', left: '52%', size: 400, colour: accent(80), delay: 0 },
    { top: '16%', left: '16%', size: 380, colour: brand(30), delay: -6 },
    { top: '36%', left: '56%', size: 400, colour: brand(24), delay: -10 },
    { top: '54%', left: '18%', size: 420, colour: accent(70), delay: -4 },
    { top: '72%', left: '54%', size: 380, colour: accent(60), delay: -14 },
  ];
  return (
    <div
      aria-hidden
      className={clsx(
        'pointer-events-none absolute -inset-x-6 -inset-y-4 -z-10 overflow-hidden',
        className,
      )}
    >
      {blobs.map((b, i) => (
        <span
          key={i}
          className="absolute rounded-full opacity-80 glass-blob blur-[90px]"
          style={{
            top: b.top,
            left: b.left,
            width: b.size,
            height: b.size,
            background: b.colour,
            animation: `float-slow ${18 + i * 3}s ease-in-out ${b.delay}s infinite`,
          }}
        />
      ))}
    </div>
  );
};

const chipTones = {
  brand: 'bg-brand-soft text-brand-ink ring-1 ring-brand/10',
  accent: 'bg-accent-soft text-ink ring-1 ring-brand-accent/30',
  good: 'bg-good-soft text-good',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  neutral: 'bg-surface-muted text-ink-muted',
  onBrand: 'bg-on-brand/15 text-on-brand ring-1 ring-on-brand/20',
  solid: 'bg-brand text-on-brand',
} as const;

/**
 * A real icon (lucide) drawn duotone: the outline in the tone's ink and a light fill of the same
 * colour inside, on a rounded tile.
 */
export const IconChip = ({
  icon: Icon,
  tone = 'brand',
  size = 'md',
  className,
}: {
  icon: LucideIcon;
  tone?: keyof typeof chipTones;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) => (
  <span
    aria-hidden
    className={clsx(
      'grid shrink-0 place-items-center',
      size === 'sm' && 'size-8 rounded-[10px]',
      size === 'md' && 'size-10 rounded-xl',
      size === 'lg' && 'size-12 rounded-2xl',
      chipTones[tone],
      className,
    )}
  >
    <Icon
      className={clsx(size === 'sm' ? 'size-4' : size === 'md' ? 'size-[18px]' : 'size-[22px]')}
      strokeWidth={1.9}
      fill="currentColor"
      fillOpacity={0.16}
    />
  </span>
);

/** A ring that sweeps round to a share (0 to 1), with anything in the middle. */
export const RingGauge = ({
  value,
  size = 64,
  stroke = 7,
  colour = 'var(--brand, #1f5a48)',
  track = 'var(--surface-muted)',
  children,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  colour?: string;
  track?: string;
  children?: ReactNode;
  label: string;
}) => {
  const share = Math.max(0, Math.min(1, value));
  const r = 50 - stroke / 2 - 1;
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {share > 0 ? (
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={colour}
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${share * 100} 100`}
            style={{ animation: 'ring-in 1400ms var(--ease-out-quint) both' }}
          />
        ) : null}
      </svg>
      <div className="relative text-center">{children}</div>
    </div>
  );
};

/** A half-circle gauge with ticks and a knob, for "how full is the week". Value is 0 to 100. */
export const ArcGauge = ({
  value,
  caption,
  label,
}: {
  value: number | null;
  caption: string;
  label: string;
}) => {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const r = 80;
  const angle = Math.PI * (1 - v / 100);
  const knob = [100 + r * Math.cos(angle), 100 - r * Math.sin(angle)];
  const ticks = Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI * (1 - i / 20);
    const inner = i % 5 === 0 ? 96 : 99;
    return [
      100 + inner * Math.cos(a),
      100 - inner * Math.sin(a),
      100 + 104 * Math.cos(a),
      100 - 104 * Math.sin(a),
    ];
  });
  const arc = `M${100 - r},100 A${r},${r} 0 0 1 ${100 + r},100`;
  return (
    <div className="relative mx-auto w-full max-w-[280px]" role="img" aria-label={label}>
      <svg viewBox="-8 -8 216 118" className="w-full overflow-visible">
        {ticks.map(([x1, y1, x2, y2], i) => (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="var(--ink-faint)"
            strokeOpacity={i % 5 === 0 ? 0.7 : 0.3}
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        ))}
        <path
          d={arc}
          fill="none"
          stroke="var(--surface-muted)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        {v > 0 ? (
          <path
            d={arc}
            fill="none"
            stroke="var(--brand, #1f5a48)"
            strokeWidth="14"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${v} 100`}
            style={{ animation: 'ring-in 1500ms var(--ease-out-quint) both' }}
          />
        ) : null}
        {value !== null ? (
          <circle
            cx={knob[0]}
            cy={knob[1]}
            r="9"
            fill="var(--surface)"
            stroke="var(--brand-accent, #d8bf8f)"
            strokeWidth="4"
            className="animate-[fade_600ms_900ms_both]"
          />
        ) : null}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <p className="num text-[2.5rem] leading-none font-bold text-ink">
          {value === null ? '–' : `${Math.round(v)}%`}
        </p>
        <p className="mt-1 text-xs text-ink-muted">{caption}</p>
      </div>
      <div className="mt-1 flex justify-between px-1 text-[11px] text-ink-faint">
        <span>0</span>
        <span>100</span>
      </div>
    </div>
  );
};

/**
 * Thin, rounded bars in small groups (one per series) that grow in, with a legend and a light
 * tooltip per group. Good for a week of days with two or three measures on one scale.
 */
export const GroupedBars = ({
  groups,
  series,
  format = (n) => String(n),
  height = 180,
  ariaLabel,
  emphasis,
}: {
  groups: { label: string; values: number[] }[];
  series: { label: string; colour: string }[];
  format?: (n: number) => string;
  height?: number;
  ariaLabel: string;
  emphasis?: number;
}) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...groups.flatMap((g) => g.values));
  return (
    <div role="img" aria-label={ariaLabel}>
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-ink-muted">
        {series.map((s) => (
          <span key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ background: s.colour }} />
            {s.label}
          </span>
        ))}
      </div>
      <div
        className="relative flex items-end gap-2"
        style={{ height }}
        onMouseLeave={() => setHover(null)}
      >
        {[0.5, 1].map((f) => (
          <span
            key={f}
            className="absolute inset-x-0 border-t border-dashed border-line"
            style={{ bottom: `${f * 100}%` }}
          />
        ))}
        <span className="absolute inset-x-0 bottom-0 border-t border-line" />
        {groups.map((g, gi) => (
          <div
            key={g.label + gi}
            className={clsx(
              'relative flex h-full flex-1 items-end justify-center gap-1 rounded-xl transition-colors',
              hover === gi && 'bg-surface-muted/60',
            )}
            onMouseEnter={() => setHover(gi)}
          >
            {g.values.map((v, si) => (
              <span
                key={si}
                className="w-2.5 origin-bottom rounded-full animate-grow-y transition-opacity sm:w-3"
                style={{
                  height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%`,
                  background: series[si]?.colour,
                  opacity: hover !== null && hover !== gi ? 0.4 : 1,
                  animationDelay: `${gi * 70 + si * 40}ms`,
                }}
              />
            ))}
            {hover === gi ? (
              <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 min-w-36 -translate-x-1/2 rounded-xl bg-surface px-3.5 py-2.5 text-xs whitespace-nowrap shadow-[0_18px_40px_-18px_rgb(27_26_31/0.35)] ring-1 ring-line animate-pop">
                <p className="font-semibold text-ink">{g.label}</p>
                {series.map((s, si) => (
                  <p key={s.label} className="mt-1 flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: s.colour }} />
                    <span className="flex-1 text-ink-muted">{s.label}</span>
                    <span className="num ml-3 font-semibold text-ink">
                      {format(g.values[si] ?? 0)}
                    </span>
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex gap-2 text-[11px] text-ink-faint">
        {groups.map((g, gi) => (
          <span
            key={g.label + gi}
            className={clsx('flex-1 text-center', gi === emphasis && 'font-semibold text-ink')}
          >
            {g.label}
          </span>
        ))}
      </div>
    </div>
  );
};

/** A small diagonal-stripe fill (texture, not a gradient) for "share of" bars in tiles. */
export const HatchBar = ({ share, solid }: { share: number; solid?: boolean }) => (
  <div className="relative h-16 overflow-hidden rounded-xl bg-surface-muted/70">
    <div
      className={clsx(
        'absolute inset-y-0 left-0 origin-left rounded-xl animate-grow-x',
        solid ? 'bg-brand' : 'border border-brand/25',
      )}
      style={{
        width: `${Math.max(share > 0 ? 6 : 0, Math.min(1, share) * 100)}%`,
        ...(solid
          ? {}
          : {
              backgroundImage:
                'repeating-linear-gradient(135deg, color-mix(in oklab, var(--brand, #1f5a48) 30%, transparent) 0 1.5px, transparent 1.5px 9px)',
            }),
      }}
    />
  </div>
);

/** A titled frosted-glass block: the dashboard version of <Panel>. */
export const GlassPanel = ({
  title,
  subtitle,
  icon,
  action,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section className={clsx('glass flex min-w-0 flex-col rounded-[1.5rem] p-5 sm:p-6', className)}>
    <div className="mb-5 flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon ? <IconChip icon={icon} size="sm" /> : null}
        <div className="min-w-0">
          <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-sm text-ink-faint">{subtitle}</p> : null}
        </div>
      </div>
      {action}
    </div>
    {children}
  </section>
);
