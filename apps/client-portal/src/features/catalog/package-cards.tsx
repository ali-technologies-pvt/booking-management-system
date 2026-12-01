import { Check, Clock } from 'lucide-react';
import type { Service } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { formatDuration } from './format';

type Pkg = Service['packages'][number];

/** One package as a calm, full-width row: tick, name and short description, then length and price. */
const PackageRow = ({
  pkg,
  currency,
  on,
  multi,
  index,
  onToggle,
}: {
  pkg: Pkg;
  currency: Service['currency'];
  on: boolean;
  multi: boolean;
  index: number;
  onToggle: () => void;
}) => (
  <button
    type="button"
    role={multi ? 'checkbox' : 'radio'}
    aria-checked={on}
    onClick={onToggle}
    style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    className={`group flex w-full animate-rise items-start gap-4 rounded-2xl p-4 text-left ring-1 transition-[box-shadow,background-color] sm:items-center sm:p-5 ${
      on
        ? 'bg-brand-soft ring-2 ring-brand'
        : 'bg-surface ring-line hover:shadow-[var(--shadow-lift)] hover:ring-ink-faint/50'
    }`}
  >
    <span
      className={`mt-0.5 grid size-6 shrink-0 place-items-center transition sm:mt-0 ${
        multi ? 'rounded-lg' : 'rounded-full'
      } ${on ? 'bg-brand text-on-brand' : 'border-2 border-line text-transparent group-hover:border-ink-faint'}`}
    >
      <Check className="size-3.5" strokeWidth={3} />
    </span>
    <span className="min-w-0 flex-1">
      <span className="block font-display text-[17px] leading-snug font-semibold text-ink">
        {pkg.name}
      </span>
      {pkg.description ? (
        <span className="mt-0.5 line-clamp-2 block text-sm text-ink-muted">{pkg.description}</span>
      ) : null}
      <span className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-faint sm:hidden">
        <Clock className="size-3.5" /> {formatDuration(pkg.durationMin)}
      </span>
    </span>
    <span className="hidden shrink-0 items-center gap-1.5 text-sm text-ink-faint sm:flex">
      <Clock className="size-3.5" /> {formatDuration(pkg.durationMin)}
    </span>
    <span className="num w-20 shrink-0 text-right text-lg font-bold text-ink sm:w-24">
      {formatMoney(pkg.priceMinor, currency)}
    </span>
  </button>
);

/** Pick exactly one package (used inside the booking flow). */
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
    <div role="radiogroup" aria-label="Packages" className="flex flex-col gap-2.5">
      {packages.map((pkg, i) => (
        <PackageRow
          key={pkg.id}
          pkg={pkg}
          currency={service.currency}
          on={pkg.id === value}
          multi={false}
          index={i}
          onToggle={() => onChange(pkg.id)}
        />
      ))}
    </div>
  );
};

/** Pick one or several packages of the same treatment for one visit. */
export const PackagePicker = ({
  service,
  value,
  onChange,
}: {
  service: Service;
  value: string[];
  onChange: (packageIds: string[]) => void;
}) => {
  const packages = service.packages.filter((p) => p.active);
  return (
    <div role="group" aria-label="Packages" className="flex flex-col gap-2.5">
      {packages.map((pkg, i) => {
        const on = value.includes(pkg.id);
        return (
          <PackageRow
            key={pkg.id}
            pkg={pkg}
            currency={service.currency}
            on={on}
            multi
            index={i}
            onToggle={() =>
              onChange(
                on
                  ? value.filter((id) => id !== pkg.id)
                  : // Kept in the list's order, so the visit runs top to bottom.
                    packages
                      .filter((p) => p.id === pkg.id || value.includes(p.id))
                      .map((p) => p.id),
              )
            }
          />
        );
      })}
    </div>
  );
};
