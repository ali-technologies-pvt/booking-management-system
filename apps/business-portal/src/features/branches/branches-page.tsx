import clsx from 'clsx';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  type LucideIcon,
  Crown,
  DoorOpen,
  Globe2,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  branchAddressLine,
  branchMapLink,
  branchPlace,
  can,
  complianceLabels,
  type Branch,
} from '@platform/contracts';
import { ApiRequestError, minutesToClock } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  CountUp,
  Dialog,
  EmptyState,
  IconChip,
  Notice,
  PageHeader,
  Skeleton,
} from '@platform/ui';
import { useBranches } from '../../app/branches';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { BranchForm, countryNames } from './branch-form';

type Panel = { kind: 'new' } | { kind: 'edit'; branch: Branch } | null;

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The week at a glance: which days the branch opens, and from when to when. */
const OpenWeek = ({ branch }: { branch: Branch }) => {
  if (branch.openingHours.length === 0) {
    return <p className="text-sm text-ink-muted">Follows the team's working hours</p>;
  }
  const first = branch.openingHours[0];
  const same = branch.openingHours.every(
    (h) => h.startMin === first?.startMin && h.endMin === first.endMin,
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-7 gap-1">
        {DAYS.map((label, i) => {
          const weekday = (i + 1) % 7;
          const open = branch.openingHours.some((h) => h.weekday === weekday);
          return (
            <span
              key={i}
              className={clsx(
                'grid h-7 place-items-center rounded-md text-[11px] font-bold',
                open ? 'bg-brand text-on-brand' : 'bg-surface-muted text-ink-faint',
              )}
            >
              {label}
            </span>
          );
        })}
      </div>
      {same && first ? (
        <p className="text-xs text-ink-muted">
          {minutesToClock(first.startMin)} to {minutesToClock(first.endMin)}
        </p>
      ) : (
        <p className="text-xs text-ink-muted">Hours differ by day</p>
      )}
    </div>
  );
};

const Fact = ({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) => (
  <div className="flex min-w-0 items-start gap-2.5">
    <Icon className="mt-0.5 size-4 shrink-0 text-ink-faint" />
    <div className="min-w-0">
      <p className="text-[11px] font-semibold tracking-wide text-ink-faint uppercase">{label}</p>
      <p className="truncate text-sm font-semibold text-ink">{value}</p>
    </div>
  </div>
);

const BranchCard = ({
  branch,
  onEdit,
  index,
}: {
  branch: Branch;
  onEdit: () => void;
  index: number;
}) => {
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const isOwner = can(session.user.role, 'manageSettings');
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['branches'] });
  const makeMain = useMutation({
    mutationFn: () => api.makeMainBranch(branch.id),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: () => api.deleteBranch(branch.id), onSuccess: refresh });
  const toggle = useMutation({
    mutationFn: () => api.updateBranch(branch.id, { ...branch, active: !branch.active }),
    onSuccess: refresh,
  });
  const failure = [makeMain.error, remove.error, toggle.error].find(
    (e) => e instanceof ApiRequestError,
  ) as ApiRequestError | undefined;
  const map = branchMapLink(branch);
  const address = branchAddressLine(branch);
  const tax = branch.taxRateBps
    ? `${branch.taxName ?? 'Tax'} ${branch.taxRateBps / 100}%${branch.pricesIncludeTax ? ' incl.' : ' added'}`
    : 'No tax set';

  return (
    <Card
      className={clsx('flex flex-col overflow-hidden animate-rise', !branch.active && 'opacity-70')}
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div
        className={clsx(
          'relative flex items-start gap-3 px-5 pt-5 pb-4',
          branch.isDefault ? 'bg-brand text-on-brand' : 'bg-accent-soft text-ink',
        )}
      >
        <IconChip
          icon={branch.isDefault ? Crown : Building2}
          tone={branch.isDefault ? 'onBrand' : 'brand'}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-display text-xl font-semibold">{branch.name}</h3>
          </div>
          <p
            className={clsx(
              'mt-0.5 text-sm',
              branch.isDefault ? 'text-on-brand/80' : 'text-ink-muted',
            )}
          >
            {branchPlace(branch)} · {countryNames[branch.country]}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {branch.isDefault ? (
            <span className="rounded-full bg-on-brand/15 px-2.5 py-1 text-xs font-semibold ring-1 ring-on-brand/25">
              Main branch
            </span>
          ) : null}
          {branch.active ? null : <Badge tone="warn">Closed</Badge>}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 size-4 shrink-0 text-brand-ink" />
          <p className="text-sm text-ink">{address || 'Add the address so clients can find you'}</p>
        </div>
        <OpenWeek branch={branch} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4">
          <Fact icon={Globe2} label="Time zone" value={branch.timezone.replace(/_/g, ' ')} />
          <Fact icon={Receipt} label={`Money · ${branch.currency}`} value={tax} />
          <Fact icon={Users} label="Team" value={`${branch.staffCount} working here`} />
          <Fact
            icon={DoorOpen}
            label="Rooms"
            value={branch.rooms ? `${branch.rooms} at once` : 'No limit'}
          />
          <Fact
            icon={ShieldCheck}
            label="Privacy"
            value={complianceLabels[branch.compliance].name}
          />
          <Fact icon={Phone} label="Phone" value={branch.phone ?? 'Not set'} />
        </div>
        {failure ? <Notice>{failure.message}</Notice> : null}
        {confirm ? (
          <Notice tone="warn">
            <div className="flex flex-wrap items-center justify-between gap-2">
              Remove {branch.name} for good?
              <span className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                  Keep
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={remove.isPending}
                  onClick={() => remove.mutate()}
                >
                  Remove
                </Button>
              </span>
            </div>
          </Notice>
        ) : null}
        <div className="mt-auto flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="secondary"
            icon={<Pencil className="size-4" />}
            onClick={onEdit}
          >
            Edit
          </Button>
          {map ? (
            <a
              href={map}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-ink-muted ring-1 ring-line transition hover:bg-surface-muted hover:text-ink"
            >
              <Navigation className="size-4" /> Map
            </a>
          ) : null}
          {!branch.isDefault && isOwner && branch.active ? (
            <Button
              size="sm"
              variant="ghost"
              loading={makeMain.isPending}
              onClick={() => makeMain.mutate()}
            >
              Make main
            </Button>
          ) : null}
          {!branch.isDefault ? (
            <Button
              size="sm"
              variant="ghost"
              loading={toggle.isPending}
              onClick={() => toggle.mutate()}
            >
              {branch.active ? 'Close' : 'Reopen'}
            </Button>
          ) : null}
          {!branch.isDefault && !session.user.branchIds ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${branch.name}`}
              icon={<Trash2 className="size-4" />}
              onClick={() => setConfirm(true)}
            />
          ) : null}
        </div>
      </div>
    </Card>
  );
};

/**
 * Every location of the business. Each branch has its own address, time zone, currency, tax,
 * opening hours, rooms, team and privacy rules; clients and patient records are shared.
 */
export const BranchesPage = () => {
  const { branches } = useBranches();
  const business = useBusiness();
  const { session } = useSignedIn();
  const [panel, setPanel] = useState<Panel>(null);
  const loading = branches.length === 0;
  const open = branches.filter((b) => b.active);
  const cities = new Set(branches.map((b) => `${b.city ?? b.name}:${b.country}`)).size;
  const countries = new Set(branches.map((b) => b.country)).size;
  const team = branches.reduce((n, b) => n + b.staffCount, 0);
  const mayAdd = !session.user.branchIds;

  const stats = [
    { label: 'Branches open', value: open.length, icon: Building2 },
    { label: 'Cities', value: cities, icon: MapPin },
    { label: 'Countries', value: countries, icon: Globe2 },
    { label: 'Team across branches', value: team, icon: Users },
  ];

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle={`Every location of ${business.name}: address, hours, prices, team and tax. Clients and patient records are shared by all of them.`}
        actions={
          mayAdd ? (
            <Button icon={<Plus className="size-4" />} onClick={() => setPanel({ kind: 'new' })}>
              Add branch
            </Button>
          ) : undefined
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(({ label, value, icon }, i) => (
          <div
            key={label}
            className={clsx(
              'flex items-center gap-3 rounded-[var(--radius-card)] p-4 animate-rise',
              i === 0 ? 'bg-brand text-on-brand' : 'border border-line bg-surface text-ink',
            )}
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <IconChip icon={icon} tone={i === 0 ? 'onBrand' : i === 1 ? 'accent' : 'brand'} />
            <div>
              <p className="num text-3xl leading-none font-bold">
                <CountUp value={value} />
              </p>
              <p
                className={clsx(
                  'mt-1 text-xs font-semibold',
                  i === 0 ? 'text-on-brand/80' : 'text-ink-muted',
                )}
              >
                {label}
              </p>
            </div>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-96" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {branches.map((branch, i) => (
            <BranchCard
              key={branch.id}
              branch={branch}
              index={i}
              onEdit={() => setPanel({ kind: 'edit', branch })}
            />
          ))}
          {mayAdd ? (
            <button
              type="button"
              onClick={() => setPanel({ kind: 'new' })}
              className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-line p-6 text-center transition hover:border-brand/50 hover:bg-brand-soft/40"
            >
              <IconChip icon={Plus} tone="accent" size="lg" />
              <span className="font-display text-lg font-semibold text-ink">
                Open another branch
              </span>
              <span className="max-w-xs text-sm text-ink-muted">
                Another city, state or country. It gets its own hours, team, prices and tax.
              </span>
            </button>
          ) : null}
        </div>
      )}

      {branches.length === 1 && mayAdd ? (
        <Card className="mt-6">
          <EmptyState
            icon={<Building2 />}
            title="One location for now"
            body="When you open a second branch, a branch switcher appears at the top of the menu, and Today, Calendar, Bookings, Clients, Reports and Campaigns can show one branch or all of them."
          />
        </Card>
      ) : null}

      <Dialog
        open={panel !== null}
        title={panel?.kind === 'edit' ? `Edit ${panel.branch.name}` : 'New branch'}
        onClose={() => setPanel(null)}
      >
        {panel ? (
          <BranchForm
            key={panel.kind === 'edit' ? panel.branch.id : 'new'}
            branch={panel.kind === 'edit' ? panel.branch : undefined}
            onDone={() => setPanel(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
};
