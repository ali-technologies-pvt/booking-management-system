import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import {
  billingMethodLabels,
  billingMethodSchema,
  planPrice,
  type SubscriptionInput,
  type SubscriptionStatus,
  type TenantDetail,
} from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Dialog, Field, Input, Notice, Panel, Select, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { PlanBadge, subscriptionLabels } from '../../components/bits';
import { formatDate, relativeDays } from '../../lib/format';
import { fromMinor, money, toMinor } from '../../lib/money';

const dateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : '');
const fromDateInput = (value: string) =>
  value ? new Date(`${value}T23:59:59.000Z`).toISOString() : null;

/** The business's plan, its paid period, and payments recorded against it. */
export const TenantPlanTab = ({ tenant }: { tenant: TenantDetail }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const subscription = useQuery({
    queryKey: ['platform', 'subscription', tenant.id],
    queryFn: () => api.subscription(tenant.id),
  });
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: () => api.plans() });
  const payments = useQuery({
    queryKey: ['platform', 'tenant-payments', tenant.id],
    queryFn: () => api.tenantPayments(tenant.id),
  });
  const [draft, setDraft] = useState<SubscriptionInput | null>(null);
  const [paying, setPaying] = useState(false);
  const [defaultTrialEnd] = useState(() => new Date(Date.now() + 14 * 86_400_000).toISOString());

  const refresh = () => {
    for (const key of [
      ['platform', 'subscription', tenant.id],
      ['platform', 'tenant-payments', tenant.id],
      ['platform', 'tenant', tenant.id],
      ['platform', 'tenants'],
      ['platform', 'billing'],
      ['platform', 'plans'],
    ])
      void queryClient.invalidateQueries({ queryKey: key });
  };
  const save = useMutation({
    mutationFn: (input: SubscriptionInput) => api.setSubscription(tenant.id, input),
    onSuccess: () => {
      setDraft(null);
      refresh();
    },
  });

  if (subscription.isPending || !plans.data) return <Skeleton className="h-72" />;
  const sub = subscription.data ?? null;
  const current: SubscriptionInput =
    draft ??
    (sub
      ? {
          planId: sub.planId,
          status: sub.status,
          trialEndsAt: sub.trialEndsAt,
          paidUntil: sub.paidUntil,
          note: sub.note,
        }
      : {
          planId: plans.data[0]?.id ?? '',
          status: 'trialing',
          trialEndsAt: defaultTrialEnd,
          paidUntil: null,
          note: null,
        });
  const chosen = plans.data.find((p) => p.id === current.planId);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(current);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col gap-6">
        <div className="rounded-[var(--radius-panel)] bg-panel p-6 text-ink">
          <p className="text-sm text-brand-ink">Current plan</p>
          {sub ? (
            <>
              <p className="mt-1 text-3xl font-bold">{sub.planName}</p>
              <p className="num mt-4 text-4xl font-bold">
                {money(sub.priceMinor, sub.currency)}
                <span className="ml-1 font-sans text-sm font-medium tracking-normal text-ink-muted">
                  a month
                </span>
              </p>
              <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-ink-muted">Status</dt>
                  <dd className="font-semibold">{subscriptionLabels[sub.status]}</dd>
                </div>
                {sub.status === 'trialing' && sub.trialEndsAt ? (
                  <div>
                    <dt className="text-ink-muted">Trial ends</dt>
                    <dd className="font-semibold">
                      {formatDate(sub.trialEndsAt)} ({relativeDays(sub.trialEndsAt)})
                    </dd>
                  </div>
                ) : (
                  <div>
                    <dt className="text-ink-muted">Paid until</dt>
                    <dd className="font-semibold">
                      {sub.paidUntil
                        ? `${formatDate(sub.paidUntil)} (${relativeDays(sub.paidUntil)})`
                        : 'No end date'}
                    </dd>
                  </div>
                )}
              </dl>
              {sub.note ? <p className="mt-4 text-sm text-ink-muted">{sub.note}</p> : null}
            </>
          ) : (
            <p className="mt-2 text-ink-muted">
              Not on a plan. Every feature is on with no limits until you choose one.
            </p>
          )}
          <div className="mt-6">
            <Button
              variant="inverse"
              icon={<Plus className="size-4" />}
              disabled={!sub}
              onClick={() => setPaying(true)}
            >
              Record a payment
            </Button>
          </div>
        </div>

        <Panel title="Payments" subtitle="Money this business has paid you.">
          {!payments.data ? (
            <Skeleton className="h-24" />
          ) : payments.data.length === 0 ? (
            <p className="text-sm text-ink-muted">None recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {payments.data.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-semibold text-ink">
                      {p.months} {p.months === 1 ? 'month' : 'months'},{' '}
                      {billingMethodLabels[p.method].toLowerCase()}
                    </p>
                    <p className="text-sm text-ink-faint">
                      {formatDate(p.paidAt)}
                      {p.reference ? `, ref ${p.reference}` : ''}
                      {p.recordedBy ? `, by ${p.recordedBy}` : ''}
                    </p>
                  </div>
                  <p className="num text-lg font-bold text-ink">
                    {money(p.amountMinor, p.currency)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={sub ? 'Change plan' : 'Put on a plan'} subtitle="Changes apply at once.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          {save.error instanceof ApiRequestError ? <Notice>{save.error.message}</Notice> : null}
          <div className="grid gap-2 sm:grid-cols-3">
            {plans.data.map((plan) => (
              <button
                key={plan.id}
                type="button"
                onClick={() => setDraft({ ...current, planId: plan.id })}
                className={`rounded-2xl border-2 p-4 text-left transition-colors ${
                  plan.id === current.planId
                    ? 'border-blue bg-brand-soft'
                    : 'border-line hover:border-ink-faint/50'
                }`}
              >
                <p className="font-semibold text-ink">{plan.name}</p>
                <p className="num text-xl font-bold text-ink">
                  {money(planPrice(plan, tenant.currency), tenant.currency)}
                </p>
                {plan.active ? null : <p className="text-xs text-warn">Hidden plan</p>}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Status">
              {(p) => (
                <Select
                  {...p}
                  value={current.status}
                  onChange={(e) =>
                    setDraft({ ...current, status: e.target.value as SubscriptionStatus })
                  }
                >
                  {(Object.keys(subscriptionLabels) as SubscriptionStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {subscriptionLabels[s]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Trial ends">
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={dateInput(current.trialEndsAt)}
                  onChange={(e) =>
                    setDraft({ ...current, trialEndsAt: fromDateInput(e.target.value) })
                  }
                />
              )}
            </Field>
            <Field label="Paid until">
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={dateInput(current.paidUntil)}
                  onChange={(e) =>
                    setDraft({ ...current, paidUntil: fromDateInput(e.target.value) })
                  }
                />
              )}
            </Field>
          </div>
          <Field label="Note" hint="Only the platform team sees this.">
            {(p) => (
              <Input
                {...p}
                maxLength={300}
                value={current.note ?? ''}
                onChange={(e) => setDraft({ ...current, note: e.target.value || null })}
              />
            )}
          </Field>
          {chosen ? (
            <p className="text-sm text-ink-muted">
              {chosen.name}:{' '}
              {chosen.maxStaff === null
                ? 'unlimited team'
                : `up to ${chosen.maxStaff} team members`}
              ,{' '}
              {chosen.maxBranches === null
                ? 'unlimited branches'
                : `up to ${chosen.maxBranches} ${chosen.maxBranches === 1 ? 'branch' : 'branches'}`}
              ,{' '}
              {chosen.maxBookingsPerMonth === null
                ? 'unlimited bookings'
                : `${chosen.maxBookingsPerMonth} bookings a month`}
              .
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            {sub ? <PlanBadge name={sub.planName} status={sub.status} /> : <span />}
            <Button type="submit" loading={save.isPending} disabled={!draft && Boolean(sub)}>
              Save plan
            </Button>
          </div>
        </form>
      </Panel>

      {paying && sub ? (
        <PaymentDialog
          tenantId={tenant.id}
          currency={tenant.currency}
          monthly={sub.priceMinor}
          onClose={() => setPaying(false)}
          onSaved={() => {
            setPaying(false);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
};

const PaymentDialog = ({
  tenantId,
  currency,
  monthly,
  onClose,
  onSaved,
}: {
  tenantId: string;
  currency: TenantDetail['currency'];
  monthly: number;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { api } = useSignedIn();
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(fromMinor(monthly));
  const [method, setMethod] =
    useState<(typeof billingMethodSchema.options)[number]>('bank_transfer');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(() => new Date().toISOString().slice(0, 10));
  const record = useMutation({
    mutationFn: () =>
      api.recordPayment(tenantId, {
        amountMinor: toMinor(amount),
        months,
        method,
        reference: reference.trim() || null,
        paidAt: new Date(`${paidOn}T12:00:00.000Z`).toISOString(),
      }),
    onSuccess: onSaved,
  });

  return (
    <Dialog open title="Record a payment" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          record.mutate();
        }}
      >
        {record.error instanceof ApiRequestError ? <Notice>{record.error.message}</Notice> : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Months it covers">
            {(p) => (
              <Select
                {...p}
                value={months}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setMonths(next);
                  setAmount(fromMinor(monthly * next));
                }}
              >
                {[1, 2, 3, 6, 12].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'month' : 'months'}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={`Amount (${currency})`}>
            {(p) => (
              <Input
                {...p}
                required
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label="Method">
            {(p) => (
              <Select
                {...p}
                value={method}
                onChange={(e) => setMethod(e.target.value as typeof method)}
              >
                {billingMethodSchema.options.map((m) => (
                  <option key={m} value={m}>
                    {billingMethodLabels[m]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Paid on">
            {(p) => (
              <Input
                {...p}
                type="date"
                required
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Reference" hint="Invoice or transfer number, if any.">
          {(p) => (
            <Input
              {...p}
              maxLength={80}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          )}
        </Field>
        <p className="text-sm text-ink-muted">
          The plan becomes active and its paid period moves forward by {months}{' '}
          {months === 1 ? 'month' : 'months'}.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={record.isPending}>
            Record payment
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
