import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { planFeatureKeys, planFeatureLabels, type Plan, type PlanInput } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  Notice,
  PageHeader,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { Toggle } from '../../components/bits';
import { formatCount } from '../../lib/format';
import { fromMinor, money, toMinor } from '../../lib/money';

const blank: PlanInput = {
  code: '',
  name: '',
  description: null,
  priceUsdMinor: 0,
  priceGbpMinor: 0,
  pricePkrMinor: 0,
  maxStaff: null,
  maxBookingsPerMonth: null,
  maxBranches: null,
  features: {
    onlinePayments: true,
    whatsapp: true,
    sms: true,
    promoCodes: true,
    reports: true,
    teamNotifications: true,
  },
  active: true,
  sortOrder: 0,
};

const limitText = (n: number | null, unit: string) =>
  n === null ? `Unlimited ${unit}` : `${formatCount(n)} ${unit}`;

/** What the platform sells: prices per currency, limits and features. */
export const PlansPage = () => {
  const { api } = useSignedIn();
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: () => api.plans() });
  const [editing, setEditing] = useState<{ id: string | null; input: PlanInput } | null>(null);

  const open = (plan: Plan | null) => {
    if (!plan) {
      setEditing({ id: null, input: { ...blank, sortOrder: (plans.data?.length ?? 0) + 1 } });
      return;
    }
    const { id, businesses: _businesses, ...input } = plan;
    setEditing({ id, input });
  };

  return (
    <>
      <PageHeader
        title="Plans"
        subtitle="Prices are monthly. Limits and features apply to a business the moment its plan changes."
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => open(null)}>
            New plan
          </Button>
        }
      />
      {!plans.data ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {plans.data.map((plan, index) => {
            const featured = index === 1;
            return (
              <div
                key={plan.id}
                className={`flex flex-col rounded-[var(--radius-card)] border p-6 ${featured ? 'border-brand-accent bg-panel text-ink' : 'border-line bg-surface text-ink'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className={`text-2xl font-bold ${featured ? 'text-ink' : 'text-ink'}`}>
                      {plan.name}
                    </h2>
                    <p className={`mt-1 text-sm ${featured ? 'text-brand-ink' : 'text-ink-faint'}`}>
                      {plan.description ?? 'No description'}
                    </p>
                  </div>
                  {plan.active ? null : <Badge tone="warn">Hidden</Badge>}
                </div>
                <p className="num mt-6 text-5xl font-bold">
                  {money(plan.priceUsdMinor, 'USD')}
                  <span
                    className={`ml-1 font-sans text-sm font-medium tracking-normal ${featured ? 'text-ink-muted' : 'text-ink-faint'}`}
                  >
                    a month
                  </span>
                </p>
                <p className={`mt-1 text-sm ${featured ? 'text-ink-muted' : 'text-ink-muted'}`}>
                  {money(plan.priceGbpMinor, 'GBP')} in the UK, {money(plan.pricePkrMinor, 'PKR')}{' '}
                  in Pakistan
                </p>
                <ul className="mt-6 flex flex-col gap-2 text-sm">
                  <li className="font-semibold">{limitText(plan.maxStaff, 'team members')}</li>
                  <li className="font-semibold">{limitText(plan.maxBranches, 'branches')}</li>
                  <li className="font-semibold">
                    {limitText(plan.maxBookingsPerMonth, 'bookings a month')}
                  </li>
                  {planFeatureKeys.map((key) => (
                    <li
                      key={key}
                      className={`flex items-center gap-2 ${plan.features[key] ? '' : 'text-ink-faint'}`}
                    >
                      {plan.features[key] ? (
                        <Check className={`size-4 ${featured ? 'text-brand-ink' : 'text-blue'}`} />
                      ) : (
                        <Minus className="size-4" />
                      )}
                      {planFeatureLabels[key]}
                    </li>
                  ))}
                </ul>
                <div
                  className={`mt-6 flex items-center justify-between border-t pt-4 ${'border-line'}`}
                >
                  <p className="text-sm">
                    <span className="num text-lg font-bold">{formatCount(plan.businesses)}</span>{' '}
                    {plan.businesses === 1 ? 'business' : 'businesses'}
                  </p>
                  <Button
                    size="sm"
                    variant={featured ? 'primary' : 'secondary'}
                    icon={<Pencil className="size-4" />}
                    onClick={() => open(plan)}
                  >
                    Edit
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editing ? (
        <PlanEditor
          key={editing.id ?? 'new'}
          id={editing.id}
          initial={editing.input}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
};

const PlanEditor = ({
  id,
  initial,
  onClose,
}: {
  id: string | null;
  initial: PlanInput;
  onClose: () => void;
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [input, setInput] = useState(initial);
  const [prices, setPrices] = useState({
    USD: fromMinor(initial.priceUsdMinor),
    GBP: fromMinor(initial.priceGbpMinor),
    PKR: fromMinor(initial.pricePkrMinor),
  });
  const [limits, setLimits] = useState({
    staff: initial.maxStaff?.toString() ?? '',
    bookings: initial.maxBookingsPerMonth?.toString() ?? '',
    branches: initial.maxBranches?.toString() ?? '',
  });

  const done = () => {
    void queryClient.invalidateQueries({ queryKey: ['platform', 'plans'] });
    onClose();
  };
  const save = useMutation({
    mutationFn: (next: PlanInput) => (id ? api.updatePlan(id, next) : api.createPlan(next)),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: () => api.deletePlan(id ?? ''),
    onSuccess: done,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({
      ...input,
      priceUsdMinor: toMinor(prices.USD),
      priceGbpMinor: toMinor(prices.GBP),
      pricePkrMinor: toMinor(prices.PKR),
      maxStaff: limits.staff.trim() ? Number(limits.staff) : null,
      maxBookingsPerMonth: limits.bookings.trim() ? Number(limits.bookings) : null,
      maxBranches: limits.branches.trim() ? Number(limits.branches) : null,
    });
  };
  const error = save.error ?? remove.error;

  return (
    <Dialog open title={id ? `Edit ${initial.name}` : 'New plan'} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error instanceof ApiRequestError ? <Notice>{error.message}</Notice> : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name">
            {(p) => (
              <Input
                {...p}
                required
                value={input.name}
                onChange={(e) => setInput({ ...input, name: e.target.value })}
              />
            )}
          </Field>
          <Field label="Code" hint="Short, lowercase, never shown to clients.">
            {(p) => (
              <Input
                {...p}
                required
                pattern="[a-z0-9\-]{2,30}"
                value={input.code}
                onChange={(e) => setInput({ ...input, code: e.target.value.toLowerCase() })}
              />
            )}
          </Field>
        </div>
        <Field label="Description">
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={200}
              value={input.description ?? ''}
              onChange={(e) => setInput({ ...input, description: e.target.value || null })}
            />
          )}
        </Field>
        <div className="grid grid-cols-3 gap-3">
          {(['USD', 'GBP', 'PKR'] as const).map((currency) => (
            <Field key={currency} label={`Price ${currency}`}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  value={prices[currency]}
                  onChange={(e) => setPrices({ ...prices, [currency]: e.target.value })}
                />
              )}
            </Field>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Team members" hint="Empty means unlimited.">
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={limits.staff}
                onChange={(e) => setLimits({ ...limits, staff: e.target.value.replace(/\D/g, '') })}
              />
            )}
          </Field>
          <Field label="Bookings a month" hint="Empty means unlimited.">
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={limits.bookings}
                onChange={(e) =>
                  setLimits({ ...limits, bookings: e.target.value.replace(/\D/g, '') })
                }
              />
            )}
          </Field>
          <Field label="Branches" hint="Locations a business can run. Empty means unlimited.">
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={limits.branches}
                onChange={(e) =>
                  setLimits({ ...limits, branches: e.target.value.replace(/\D/g, '') })
                }
              />
            )}
          </Field>
        </div>
        <div className="rounded-2xl border border-line px-4 py-2">
          {planFeatureKeys.map((key) => (
            <Toggle
              key={key}
              label={planFeatureLabels[key]}
              checked={input.features[key]}
              onChange={(next) =>
                setInput({ ...input, features: { ...input.features, [key]: next } })
              }
            />
          ))}
          <div className="border-t border-line">
            <Toggle
              label="Offer to new businesses"
              hint="Switched off, existing businesses keep it but nobody new can be put on it."
              checked={input.active}
              onChange={(active) => setInput({ ...input, active })}
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          {id ? (
            <Button
              type="button"
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save plan
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  );
};
