import { MapPin } from 'lucide-react';
import type { Branch, Currency, ServiceBranch } from '@platform/contracts';
import { formatMoney } from '@platform/sdk';
import { Input } from '@platform/ui';

export interface BranchPriceRow {
  branchId: string;
  offered: boolean;
  /** Typed money, empty means the normal price. */
  price: string;
}

export const toRows = (branches: Branch[], saved: ServiceBranch[]): BranchPriceRow[] =>
  branches.map((b) => {
    const row = saved.find((s) => s.branchId === b.id);
    return {
      branchId: b.id,
      offered: row?.offered ?? true,
      price:
        row?.priceMinor !== undefined && row.priceMinor !== null
          ? (row.priceMinor / 100).toFixed(2).replace(/\.00$/, '')
          : '',
    };
  });

/**
 * Price and availability per branch. A branch in the business currency can leave the price
 * empty to use the normal one; a branch in another currency needs its own price to sell it.
 */
export const BranchPrices = ({
  branches,
  rows,
  basePriceMinor,
  baseCurrency,
  onChange,
}: {
  branches: Branch[];
  rows: BranchPriceRow[];
  basePriceMinor: number | null;
  baseCurrency: Currency;
  onChange: (rows: BranchPriceRow[]) => void;
}) => {
  const edit = (branchId: string, patch: Partial<BranchPriceRow>) =>
    onChange(rows.map((r) => (r.branchId === branchId ? { ...r, ...patch } : r)));
  return (
    <fieldset className="flex flex-col gap-2 rounded-2xl border border-line bg-canvas p-4">
      <legend className="px-1 text-[13px] font-bold tracking-wide text-ink uppercase">
        Price at each branch
      </legend>
      <p className="-mt-1 text-sm text-ink-faint">
        Leave a price empty to use the normal price. Packages follow the same ratio.
      </p>
      {branches.map((b) => {
        const row = rows.find((r) => r.branchId === b.id);
        if (!row) return null;
        const foreign = b.currency !== baseCurrency;
        const missing = foreign && row.offered && !row.price.trim();
        return (
          <div
            key={b.id}
            className="flex flex-wrap items-center gap-3 rounded-xl bg-surface px-3 py-2.5 ring-1 ring-line"
          >
            <label className="flex min-w-0 flex-1 items-center gap-2.5">
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={row.offered}
                onChange={(e) => edit(b.id, { offered: e.target.checked })}
              />
              <MapPin className="size-3.5 shrink-0 text-ink-faint" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{b.name}</span>
                <span
                  className={`block text-xs ${missing ? 'font-semibold text-warn' : 'text-ink-faint'}`}
                >
                  {!row.offered
                    ? 'Not offered here'
                    : missing
                      ? `Needs a price in ${b.currency} to be booked`
                      : row.price.trim()
                        ? `Own price in ${b.currency}`
                        : basePriceMinor !== null
                          ? `Normal price, ${formatMoney(basePriceMinor, baseCurrency)}`
                          : 'Normal price'}
                </span>
              </span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-ink-muted">{b.currency}</span>
              <Input
                inputMode="decimal"
                aria-label={`Price at ${b.name}`}
                className="w-28"
                disabled={!row.offered}
                placeholder={foreign ? 'Price' : 'Normal'}
                value={row.price}
                onChange={(e) => edit(b.id, { price: e.target.value })}
              />
            </div>
          </div>
        );
      })}
    </fieldset>
  );
};
