import { useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowDownUp, CalendarRange, Check, Search, SlidersHorizontal, X } from 'lucide-react';
import type { AppointmentStatus, Currency, PaymentMethod } from '@platform/contracts';
import {
  activeFilterCount,
  bookingRangeLabels,
  bookingSortLabels,
  bookingSortValues,
  defaultBookingFilters,
  formatShortDate,
  type BookingFilters,
  type BookingRange,
  type BookingSort,
  type BookingWhen,
} from '@platform/sdk';
import type { Country } from '@platform/contracts';
import { Button, Input, Select } from './components';
import { Dialog } from './dialog';

export interface FilterOption {
  id: string;
  name: string;
}

const whenLabels: Record<BookingWhen, string> = {
  all: 'All',
  upcoming: 'Upcoming',
  past: 'Past',
  cancelled: 'Cancelled',
};

const paymentLabels: Record<PaymentMethod, string> = {
  pay_at_clinic: 'Pay at the clinic',
  card: 'Card online',
  bank_transfer: 'Bank transfer',
};

const currencySymbol = (currency: Currency) =>
  new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
    .formatToParts(0)
    .find((p) => p.type === 'currency')?.value ?? currency;

/** A pill that is on or off. Solid when on, so the choice reads at a glance. */
const Chip = ({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={clsx(
      'flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition',
      on ? 'bg-brand text-on-brand' : 'bg-surface text-ink ring-1 ring-line hover:ring-ink-faint',
    )}
  >
    {on ? <Check className="size-3.5" /> : null}
    {children}
  </button>
);

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <fieldset className="flex flex-col gap-2.5">
    <legend className="mb-2.5 text-sm font-semibold text-ink">{title}</legend>
    {children}
  </fieldset>
);

/**
 * Search, tabs and every filter for a list of bookings, with removable chips for what is on.
 * The full set opens in a sheet (bottom sheet on phones), so the list itself stays calm.
 * State lives with the caller (usually the address bar), so Back and shared links keep it.
 */
export const BookingFilterBar = ({
  filters,
  onChange,
  counts,
  resultCount,
  services,
  staff,
  statuses,
  currency,
  country,
  searchPlaceholder,
  ranges = ['any', 'next7', 'next30', 'last30', 'last90', 'thisYear', 'custom'],
  showPayment = true,
  defaults = defaultBookingFilters,
  tabs = true,
}: {
  filters: BookingFilters;
  onChange: (next: BookingFilters) => void;
  /** Counts for the tabs. */
  counts: Record<BookingWhen, number>;
  /** How many bookings the current filters show. */
  resultCount: number;
  services: FilterOption[];
  staff: FilterOption[];
  /** The statuses to offer, with the words this portal uses for them. */
  statuses: { value: AppointmentStatus; label: string }[];
  currency: Currency;
  country: Country;
  searchPlaceholder: string;
  ranges?: BookingRange[];
  showPayment?: boolean;
  /** What "Clear all" goes back to. */
  defaults?: BookingFilters;
  /** Upcoming / Past / Cancelled tabs above the search. */
  tabs?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<BookingFilters>) => onChange({ ...filters, ...patch });
  const active = activeFilterCount(filters);
  const symbol = currencySymbol(currency);
  const toggleStatus = (s: AppointmentStatus) =>
    set({
      statuses: filters.statuses.includes(s)
        ? filters.statuses.filter((x) => x !== s)
        : [...filters.statuses, s],
    });
  const nameOf = (list: FilterOption[], id: string | null) =>
    list.find((o) => o.id === id)?.name ?? 'Unknown';

  const rangeText =
    filters.range === 'custom'
      ? filters.from && filters.to
        ? `${formatShortDate(filters.from, country)} to ${formatShortDate(filters.to, country)}`
        : filters.from
          ? `From ${formatShortDate(filters.from, country)}`
          : filters.to
            ? `Until ${formatShortDate(filters.to, country)}`
            : 'Any time'
      : bookingRangeLabels[filters.range];

  const chips: { key: string; label: string; clear: () => void }[] = [
    ...filters.statuses.map((s) => ({
      key: `status-${s}`,
      label: statuses.find((x) => x.value === s)?.label ?? s,
      clear: () => toggleStatus(s),
    })),
    ...(filters.range !== 'any'
      ? [
          {
            key: 'range',
            label: rangeText,
            clear: () => set({ range: 'any', from: null, to: null }),
          },
        ]
      : []),
    ...(filters.serviceId
      ? [
          {
            key: 'service',
            label: nameOf(services, filters.serviceId),
            clear: () => set({ serviceId: null }),
          },
        ]
      : []),
    ...(filters.staffId
      ? [
          {
            key: 'staff',
            label: `With ${nameOf(staff, filters.staffId)}`,
            clear: () => set({ staffId: null }),
          },
        ]
      : []),
    ...(filters.payment
      ? [
          {
            key: 'pay',
            label: paymentLabels[filters.payment],
            clear: () => set({ payment: null }),
          },
        ]
      : []),
    ...(filters.minPrice !== null || filters.maxPrice !== null
      ? [
          {
            key: 'price',
            label:
              filters.minPrice !== null && filters.maxPrice !== null
                ? `${symbol}${filters.minPrice} to ${symbol}${filters.maxPrice}`
                : filters.minPrice !== null
                  ? `From ${symbol}${filters.minPrice}`
                  : `Up to ${symbol}${filters.maxPrice}`,
            clear: () => set({ minPrice: null, maxPrice: null }),
          },
        ]
      : []),
  ];

  const clearAll = () => onChange({ ...defaults, when: filters.when, q: '' });
  const priceValue = (n: number | null) => (n === null ? '' : String(n));
  const priceOf = (text: string) => {
    const n = Number(text);
    return text.trim() === '' || !Number.isFinite(n) || n < 0 ? null : n;
  };

  return (
    <div className="flex flex-col gap-3">
      {tabs ? (
        <div
          role="tablist"
          aria-label="Which bookings"
          className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          {(Object.keys(whenLabels) as BookingWhen[]).map((when) => {
            const on = filters.when === when;
            return (
              <button
                key={when}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => set({ when })}
                className={clsx(
                  'flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition',
                  on
                    ? 'bg-brand text-on-brand'
                    : 'bg-surface text-ink-muted ring-1 ring-line hover:text-ink',
                )}
              >
                {whenLabels[when]}
                <span
                  className={clsx(
                    'num min-w-6 rounded-md px-1.5 py-0.5 text-xs',
                    on ? 'bg-brand-accent text-on-accent' : 'bg-surface-muted text-ink-faint',
                  )}
                >
                  {counts[when]}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Search bookings</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-faint" />
          <Input
            type="search"
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={searchPlaceholder}
            className="h-11 pl-10"
          />
        </label>
        <label className="hidden md:block">
          <span className="sr-only">When</span>
          <Select
            value={filters.range}
            onChange={(e) => {
              const range = e.target.value as BookingRange;
              if (range === 'custom') setOpen(true);
              set({ range });
            }}
            className="h-11 w-44"
          >
            {ranges.map((r) => (
              <option key={r} value={r}>
                {r === 'custom' && filters.range === 'custom' ? rangeText : bookingRangeLabels[r]}
              </option>
            ))}
          </Select>
        </label>
        <label className="hidden md:block">
          <span className="sr-only">Sort</span>
          <Select
            value={filters.sort}
            onChange={(e) => set({ sort: e.target.value as BookingSort })}
            className="h-11 w-52"
          >
            {bookingSortValues.map((s) => (
              <option key={s} value={s}>
                {bookingSortLabels[s]}
              </option>
            ))}
          </Select>
        </label>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={clsx(
            'flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition',
            active > 0
              ? 'bg-brand-accent text-on-accent'
              : 'bg-surface text-ink ring-1 ring-line hover:ring-ink-faint',
          )}
        >
          <SlidersHorizontal className="size-4" />
          Filters
          {active > 0 ? (
            <span className="num grid size-5 place-items-center rounded-full bg-surface text-xs text-ink">
              {active}
            </span>
          ) : null}
        </button>
      </div>

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 animate-fade">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="flex h-8 items-center gap-1 rounded-full bg-brand-soft pr-1 pl-3 text-[13px] font-semibold text-brand-ink"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.clear}
                aria-label={`Remove ${chip.label}`}
                className="grid size-6 place-items-center rounded-full transition hover:bg-surface"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={clearAll}
            className="h-8 rounded-full px-3 text-[13px] font-semibold text-ink-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Clear all
          </button>
        </div>
      ) : null}

      <Dialog open={open} title="Filter bookings" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-7 pb-2">
          <Group title="Status">
            <div className="flex flex-wrap gap-2">
              {statuses.map((s) => (
                <Chip
                  key={s.value}
                  on={filters.statuses.includes(s.value)}
                  onClick={() => toggleStatus(s.value)}
                >
                  {s.label}
                </Chip>
              ))}
            </div>
          </Group>

          <Group title="Date">
            <div className="flex flex-wrap gap-2">
              {ranges.map((r) => (
                <Chip key={r} on={filters.range === r} onClick={() => set({ range: r })}>
                  {r === 'custom' ? (
                    <>
                      <CalendarRange className="size-3.5" /> {bookingRangeLabels[r]}
                    </>
                  ) : (
                    bookingRangeLabels[r]
                  )}
                </Chip>
              ))}
            </div>
            {filters.range === 'custom' ? (
              <div className="grid grid-cols-2 gap-3 animate-fade">
                <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-muted">
                  From
                  <Input
                    type="date"
                    value={filters.from ?? ''}
                    onChange={(e) => set({ from: e.target.value || null })}
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-ink-muted">
                  To
                  <Input
                    type="date"
                    value={filters.to ?? ''}
                    onChange={(e) => set({ to: e.target.value || null })}
                  />
                </label>
              </div>
            ) : null}
          </Group>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Treatment
              <Select
                value={filters.serviceId ?? ''}
                onChange={(e) => set({ serviceId: e.target.value || null })}
              >
                <option value="">All treatments</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              With
              <Select
                value={filters.staffId ?? ''}
                onChange={(e) => set({ staffId: e.target.value || null })}
              >
                <option value="">Anyone</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          {showPayment ? (
            <Group title="Payment">
              <div className="flex flex-wrap gap-2">
                {(Object.keys(paymentLabels) as PaymentMethod[]).map((p) => (
                  <Chip
                    key={p}
                    on={filters.payment === p}
                    onClick={() => set({ payment: filters.payment === p ? null : p })}
                  >
                    {paymentLabels[p]}
                  </Chip>
                ))}
              </div>
            </Group>
          ) : null}

          <Group title="Price">
            <div className="grid grid-cols-2 gap-3">
              {(['minPrice', 'maxPrice'] as const).map((key) => (
                <label key={key} className="relative">
                  <span className="sr-only">{key === 'minPrice' ? 'Lowest' : 'Highest'} price</span>
                  <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-ink-faint">
                    {symbol}
                  </span>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder={key === 'minPrice' ? 'Lowest' : 'Highest'}
                    value={priceValue(filters[key])}
                    onChange={(e) => set({ [key]: priceOf(e.target.value) })}
                    className="pl-9"
                  />
                </label>
              ))}
            </div>
          </Group>

          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
            <span className="flex items-center gap-2">
              <ArrowDownUp className="size-4 text-ink-faint" /> Sort
            </span>
            <Select
              value={filters.sort}
              onChange={(e) => set({ sort: e.target.value as BookingSort })}
            >
              {bookingSortValues.map((s) => (
                <option key={s} value={s}>
                  {bookingSortLabels[s]}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <footer className="sticky -bottom-5 -mx-6 mt-5 -mb-5 flex items-center gap-3 border-t border-line bg-surface px-6 py-4">
          <Button variant="ghost" onClick={clearAll} disabled={active === 0}>
            Clear all
          </Button>
          <Button className="flex-1" onClick={() => setOpen(false)}>
            Show {resultCount} {resultCount === 1 ? 'booking' : 'bookings'}
          </Button>
        </footer>
      </Dialog>
    </div>
  );
};
