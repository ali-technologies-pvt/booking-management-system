import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Counts from the last shown value to `value`, easing out, so a number changing on screen
 * reads as a change rather than a flicker. Jumps straight there when motion is reduced.
 */
export const useCountUp = (value: number, durationMs = 900): number => {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - (1 - t) ** 4;
      const next = origin + (value - origin) * eased;
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);
  return shown;
};

/** A number that counts up. `format` turns the running value into text (money, percent…). */
export const CountUp = ({
  value,
  format = (n) => Math.round(n).toLocaleString(),
  className,
}: {
  value: number;
  format?: (n: number) => string;
  className?: string;
}) => {
  const shown = useCountUp(value);
  return (
    <span className={clsx('num', className)} aria-label={format(value)}>
      <span aria-hidden>{format(shown)}</span>
    </span>
  );
};

/** The platform mark: three booking slots. `animated` fills them in a loop while waiting. */
export const BrandMark = ({
  size = 40,
  animated = false,
  tone = 'navy',
  className,
}: {
  size?: number;
  animated?: boolean;
  tone?: 'navy' | 'blue';
  className?: string;
}) => {
  const bars = [
    { width: '100%', colour: '#d8bf8f' },
    { width: '66%', colour: '#ffffff' },
    { width: '84%', colour: tone === 'navy' ? '#1f5a48' : '#1b1a1f' },
  ];
  return (
    <span
      aria-hidden
      className={clsx('flex shrink-0 flex-col justify-center', className)}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: tone === 'navy' ? '#1b1a1f' : '#1f5a48',
        gap: size * 0.11,
        padding: `0 ${size * 0.22}px`,
      }}
    >
      {bars.map((bar, i) => (
        <span
          key={i}
          className="block origin-left"
          style={{
            width: bar.width,
            height: size * 0.11,
            borderRadius: size,
            background: bar.colour,
            animation: animated ? `slot 1.6s ${i * 150}ms var(--ease-out-quint) infinite` : '',
          }}
        />
      ))}
    </span>
  );
};

/** Full-area wait with the animated mark. For first loads, not for every small fetch. */
export const Preloader = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" aria-label={label} className="grid min-h-[50vh] place-items-center">
    <div className="flex flex-col items-center gap-4 animate-fade">
      <BrandMark size={56} animated className="shadow-[var(--shadow-pop)]" />
    </div>
  </div>
);

/** A thin bar across the top of the page while the next screen loads. */
export const TopProgress = () => (
  <div
    role="progressbar"
    aria-label="Loading page"
    className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden"
  >
    <div
      className="h-full w-full origin-left bg-brand"
      style={{ animation: 'progress 1.1s var(--ease-out-quint) infinite' }}
    />
  </div>
);
