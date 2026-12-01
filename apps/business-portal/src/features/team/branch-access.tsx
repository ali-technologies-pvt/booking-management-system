import clsx from 'clsx';
import { MapPin } from 'lucide-react';
import { branchPlace } from '@platform/contracts';
import { useBranches } from '../../app/branches';
import { useSignedIn } from '../../app/session';

/**
 * Which branches a login can see: every branch, or only some. Someone limited to some
 * branches can only hand out those.
 */
export const BranchAccess = ({
  value,
  onChange,
}: {
  value: string[] | null;
  onChange: (next: string[] | null) => void;
}) => {
  const { branches, multi } = useBranches();
  const { session } = useSignedIn();
  if (!multi) return null;
  const mine = session.user.branchIds ?? null;
  const choices = mine ? branches.filter((b) => mine.includes(b.id)) : branches;
  const picked = value ?? [];
  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    onChange(next);
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-semibold text-ink">Branches they can see</legend>
      {mine ? null : (
        <label
          className={clsx(
            'flex cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 transition',
            value === null ? 'bg-brand-soft ring-brand' : 'bg-surface ring-line',
          )}
        >
          <input
            type="radio"
            className="size-4 accent-brand"
            checked={value === null}
            onChange={() => onChange(null)}
          />
          <span className="text-sm font-semibold text-ink">Every branch</span>
        </label>
      )}
      <label
        className={clsx(
          'flex cursor-pointer items-center gap-3 rounded-xl p-3 ring-1 transition',
          value !== null ? 'bg-brand-soft ring-brand' : 'bg-surface ring-line',
        )}
      >
        <input
          type="radio"
          className="size-4 accent-brand"
          checked={value !== null}
          onChange={() => onChange(choices[0] ? [choices[0].id] : [])}
        />
        <span className="text-sm font-semibold text-ink">Only some branches</span>
      </label>
      {value !== null ? (
        <div className="grid gap-2 pl-2 sm:grid-cols-2">
          {choices.map((b) => (
            <label
              key={b.id}
              className={clsx(
                'flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 ring-1 transition',
                picked.includes(b.id)
                  ? 'bg-accent-soft ring-brand-accent/50'
                  : 'bg-surface ring-line',
              )}
            >
              <input
                type="checkbox"
                className="size-4 accent-brand"
                checked={picked.includes(b.id)}
                onChange={() => toggle(b.id)}
              />
              <MapPin className="size-3.5 shrink-0 text-ink-faint" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{b.name}</span>
                <span className="block truncate text-xs text-ink-faint">{branchPlace(b)}</span>
              </span>
            </label>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
};
