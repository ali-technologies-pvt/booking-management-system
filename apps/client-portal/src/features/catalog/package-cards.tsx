import { Check, Clock } from 'lucide-react';
import type { Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { formatDuration } from './format';

/** The packages of a service as large, tappable cards. One is chosen at a time. */
export const PackageCards = ({
  service,
  value,
  onChange,
}: {
  service: Service;
  value: string | null;
  onChange: (packageId: string) => void;
}) => {
  const packages = service.packages.filter((p) => p.active);
  return (
    <div role="radiogroup" aria-label="Packages" className="grid gap-3 sm:grid-cols-2">
      {packages.map((pkg) => {
        const on = pkg.id === value;
        return (
          <button
            key={pkg.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(pkg.id)}
            className={`group relative flex flex-col rounded-[var(--radius-card)] border-2 bg-surface p-5 text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] ${
              on
                ? 'border-brand shadow-[var(--shadow-lift)]'
                : 'border-line hover:border-ink-faint/60'
            }`}
          >
            <span
              className={`absolute right-4 top-4 grid size-6 place-items-center rounded-full transition ${
                on ? 'bg-brand text-on-brand' : 'border-2 border-line text-transparent'
              }`}
            >
              <Check className="size-3.5" strokeWidth={3} />
            </span>
            <span className="pr-8 font-display text-lg font-semibold text-ink">{pkg.name}</span>
            {pkg.description ? (
              <span className="mt-1 text-sm text-ink-muted">{pkg.description}</span>
            ) : null}
            <span className="mt-4 flex items-end justify-between gap-3">
              <span className="num text-2xl font-bold text-ink">
                {formatMoney(pkg.priceMinor, service.currency)}
              </span>
              <span className="flex items-center gap-1.5 text-sm text-ink-faint">
                <Clock className="size-3.5" /> {formatDuration(pkg.durationMin)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
};
