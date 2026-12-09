import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, MapPin, Navigation, Phone } from 'lucide-react';
import {
  branchAddressLine,
  branchMapLink,
  type PublicBranch,
  type PublicTenant,
} from '@platform/contracts';
import { useTenant } from '../../app/tenant-context';
import { Reveal } from './engage';
import { clock } from './format';
import { openStatus } from './profile-links';

const place = (b: PublicBranch) => [b.city, b.region].filter(Boolean).join(', ') || b.country;

/** "Prices include 17% GST" for the picked location, or null when it charges no tax. */
export const taxNote = (b: PublicBranch | null): string | null => {
  if (!b || !b.taxRateBps) return null;
  const rate = `${(b.taxRateBps / 100).toFixed(b.taxRateBps % 100 ? 1 : 0)}% ${b.taxName ?? 'tax'}`;
  return b.pricesIncludeTax ? `Prices include ${rate}` : `Prices exclude ${rate}`;
};

/**
 * "Booking at Gulberg, Lahore" with a list of the other locations. Shown only when the
 * business has more than one; everything on the page (treatments, prices, team, free times)
 * follows the choice.
 */
export const LocationPicker = ({ className = '' }: { className?: string }) => {
  const { branches, branch, pickBranch } = useTenant();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  if (!branch) return null;
  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left ring-1 ring-line transition hover:ring-brand sm:w-auto sm:min-w-80"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-accent text-on-accent">
          <MapPin className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
            Booking at
          </span>
          <span className="block truncate font-semibold text-ink">
            {branch.name}
            <span className="font-normal text-ink-muted">, {place(branch)}</span>
          </span>
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-ink-faint transition ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 animate-rise overflow-y-auto rounded-2xl bg-surface p-1.5 shadow-[var(--shadow-pop)] ring-1 ring-line sm:right-auto sm:min-w-80"
        >
          {branches.map((b) => {
            const active = b.id === branch.id;
            return (
              <li key={b.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    if (!active) pickBranch(b.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active ? 'bg-brand text-on-brand' : 'hover:bg-surface-muted'
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{b.name}</span>
                    <span
                      className={`block truncate text-xs ${active ? 'text-on-brand/80' : 'text-ink-faint'}`}
                    >
                      {branchAddressLine(b) || place(b)}
                    </span>
                  </span>
                  {active ? <Check className="size-4 shrink-0" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
};

/** Every location as a card: address, today's hours, phone, directions and "Book here". */
export const LocationsSection = ({ onBook }: { onBook: () => void }) => {
  const { branches, branch, pickBranch, tenant } = useTenant();
  if (branches.length < 2) return null;
  return (
    <section id="locations" className="flex scroll-mt-24 flex-col gap-5">
      <Reveal>
        <h2 className="text-3xl font-bold text-ink sm:text-4xl">Our locations</h2>
        <p className="mt-1 text-ink-muted">
          {branches.length} places to visit. Pick one to see its treatments, prices and free times.
        </p>
      </Reveal>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {branches.map((b, i) => (
          <LocationCard
            key={b.id}
            b={b}
            index={i}
            active={b.id === branch?.id}
            tenant={tenant}
            onBook={() => {
              if (b.id !== branch?.id) pickBranch(b.id);
              onBook();
            }}
          />
        ))}
      </div>
    </section>
  );
};

const LocationCard = ({
  b,
  index,
  active,
  tenant,
  onBook,
}: {
  b: PublicBranch;
  index: number;
  active: boolean;
  tenant: PublicTenant;
  onBook: () => void;
}) => {
  const address = branchAddressLine(b);
  const directions = branchMapLink(b);
  // Each location keeps its own clock, so "Open now" is right for a branch abroad too.
  const status = openStatus(b.openingHours, {
    ...tenant,
    timezone: b.timezone,
    country: b.country,
  });
  return (
    <Reveal
      delay={index * 70}
      className={`flex flex-col rounded-[var(--radius-panel)] bg-surface p-5 transition sm:p-6 ${
        active ? 'ring-2 ring-brand' : 'ring-1 ring-line'
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`grid size-11 shrink-0 place-items-center rounded-xl ${
            active ? 'bg-brand text-on-brand' : 'bg-brand-tint text-brand-ink'
          }`}
        >
          <MapPin className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate font-display text-xl font-semibold text-ink">{b.name}</span>
            {b.isDefault ? (
              <span className="shrink-0 rounded-full bg-brand-accent px-2 py-0.5 text-[11px] font-semibold text-on-accent">
                Main
              </span>
            ) : null}
          </p>
          <p className="text-sm text-ink-muted">{place(b)}</p>
        </div>
      </div>
      {address ? <p className="mt-4 text-[15px] text-ink">{address}</p> : null}
      {status ? (
        <p className={`mt-2 text-sm font-semibold ${status.open ? 'text-good' : 'text-ink-muted'}`}>
          {status.text}
        </p>
      ) : null}
      {b.openingHours.length ? (
        <p className="mt-1 text-xs text-ink-faint">
          {b.openingHours.length === 7
            ? 'Every day'
            : `${new Set(b.openingHours.map((h) => h.weekday)).size} days a week`}
          {', '}
          {clock(Math.min(...b.openingHours.map((h) => h.startMin)), b.country)} to{' '}
          {clock(Math.max(...b.openingHours.map((h) => h.endMin)), b.country)}
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <button
          type="button"
          onClick={onBook}
          className="flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-on-brand transition hover:bg-brand-strong"
        >
          {active ? 'Book here' : 'Book at this location'}
        </button>
        {directions ? (
          <a
            href={directions}
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center gap-2 rounded-xl bg-surface-muted px-3.5 text-sm font-semibold text-ink transition hover:bg-brand-accent hover:text-on-accent"
          >
            <Navigation className="size-4" /> Directions
          </a>
        ) : null}
        {b.phone ? (
          <a
            href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`}
            className="flex h-10 items-center gap-2 rounded-xl bg-surface-muted px-3.5 text-sm font-semibold text-ink transition hover:bg-brand-accent hover:text-on-accent"
          >
            <Phone className="size-4" /> Call
          </a>
        ) : null}
      </div>
    </Reveal>
  );
};
