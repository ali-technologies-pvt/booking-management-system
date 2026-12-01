import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Layers, MapPin } from 'lucide-react';
import { branchPlace } from '@platform/contracts';
import { useBranches } from '../app/branches';
import { useSignedIn } from '../app/session';

/**
 * Picks which branch the whole portal shows: Today, Calendar, Bookings, Clients, Reports and
 * Campaigns all follow it. "All branches" shows everything this person may see.
 */
export const BranchSwitcher = () => {
  const { branches, current, pick, multi } = useBranches();
  const { session } = useSignedIn();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const limited = (session.user.branchIds ?? null) !== null;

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

  if (!multi) return null;
  const options = [
    ...(limited && branches.length <= 1 ? [] : [{ id: null, name: 'All branches', place: '' }]),
    ...branches.map((b) => ({ id: b.id as string | null, name: b.name, place: branchPlace(b) })),
  ];

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-left transition hover:border-brand/40"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-ink ring-1 ring-brand-accent/30">
          {current ? <MapPin className="size-4" /> : <Layers className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
            Branch
          </span>
          <span className="block truncate text-[14px] font-semibold text-ink">
            {current ? current.name : 'All branches'}
          </span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-ink-faint" />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 animate-rise overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-pop)]"
        >
          {options.map((option) => {
            const active = (current?.id ?? null) === option.id;
            return (
              <li key={option.id ?? 'all'}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    pick(option.id);
                    setOpen(false);
                  }}
                  className={clsx(
                    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                    active ? 'bg-brand text-on-brand' : 'hover:bg-surface-muted',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{option.name}</span>
                    {option.place ? (
                      <span
                        className={clsx(
                          'block truncate text-xs',
                          active ? 'text-on-brand/80' : 'text-ink-faint',
                        )}
                      >
                        {option.place}
                      </span>
                    ) : (
                      <span
                        className={clsx(
                          'block text-xs',
                          active ? 'text-on-brand/80' : 'text-ink-faint',
                        )}
                      >
                        Every location together
                      </span>
                    )}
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

/** Phones: the same choice as a row of pills under the top bar. */
export const BranchPills = () => {
  const { branches, current, pick, multi } = useBranches();
  const { session } = useSignedIn();
  if (!multi) return null;
  const limited = (session.user.branchIds ?? null) !== null;
  const options = [
    ...(limited && branches.length <= 1 ? [] : [{ id: null as string | null, name: 'All' }]),
    ...branches.map((b) => ({ id: b.id as string | null, name: b.name })),
  ];
  return (
    <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden print:hidden">
      {options.map((o) => {
        const active = (current?.id ?? null) === o.id;
        return (
          <button
            key={o.id ?? 'all'}
            type="button"
            onClick={() => pick(o.id)}
            className={clsx(
              'flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition',
              active ? 'bg-brand text-on-brand' : 'bg-surface text-ink-muted ring-1 ring-line',
            )}
          >
            {o.id ? <MapPin className="size-3.5" /> : <Layers className="size-3.5" />}
            {o.name}
          </button>
        );
      })}
    </div>
  );
};

/** A small "at <branch>" tag for rows that belong to one location. */
export const BranchTag = ({ name, className }: { name: string | null; className?: string }) =>
  name ? (
    <span
      className={clsx(
        'inline-flex max-w-full items-center gap-1 truncate rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-ink ring-1 ring-brand-accent/25',
        className,
      )}
    >
      <MapPin className="size-3 shrink-0" />
      <span className="truncate">{name}</span>
    </span>
  ) : null;
