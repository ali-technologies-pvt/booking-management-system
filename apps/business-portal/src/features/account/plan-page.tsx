import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Check, LifeBuoy, Minus } from 'lucide-react';
import { planFeatureKeys, planFeatureLabels } from '@platform/contracts';
import { PageHeader, Panel, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { wholeMoney } from '../../lib/money';

const statusText = {
  trialing: 'Free trial',
  active: 'Active',
  past_due: 'Payment due',
  cancelled: 'Cancelled',
} as const;

const formatDay = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(iso),
  );

const Meter = ({ label, used, limit }: { label: string; used: number; limit: number | null }) => {
  const share = limit ? Math.min(1, used / limit) : 0;
  const tight = limit !== null && share >= 0.85;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-ink">{label}</p>
        <p className="text-sm text-ink-muted">
          <span className="num text-lg font-bold text-ink">{used.toLocaleString()}</span>
          {limit === null ? ' of unlimited' : ` of ${limit.toLocaleString()}`}
        </p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-muted">
        <div
          className={`h-full origin-left rounded-full animate-grow-x ${tight ? 'bg-warn' : 'bg-brand'}`}
          style={{ width: `${limit === null ? 6 : Math.max(2, share * 100)}%` }}
        />
      </div>
    </div>
  );
};

/** What the business pays for, how much of it is used, and how to change it. */
export const PlanPage = () => {
  const { api } = useSignedIn();
  const plan = useQuery({ queryKey: ['account', 'plan'], queryFn: () => api.myPlan() });
  const [now] = useState(() => Date.now());
  if (!plan.data) return <Skeleton className="h-96" />;
  const { subscription: sub, limits, usage, features, supportEmail } = plan.data;
  const daysLeft = sub?.trialEndsAt
    ? Math.max(0, Math.ceil((Date.parse(sub.trialEndsAt) - now) / 86_400_000))
    : null;

  return (
    <>
      <PageHeader title="Your plan" subtitle="What is included and how much of it you are using." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="rounded-[var(--radius-panel)] bg-brand p-6 text-on-brand sm:p-8">
          <p className="text-sm text-on-brand/80">
            {sub ? statusText[sub.status] : 'Everything included'}
          </p>
          <p className="mt-1 text-4xl font-bold">{sub?.planName ?? 'Full access'}</p>
          {sub ? (
            <p className="num mt-6 text-5xl font-bold">
              {wholeMoney(sub.priceMinor, sub.currency)}
              <span className="ml-1 font-sans text-sm font-medium tracking-normal text-on-brand/70">
                a month
              </span>
            </p>
          ) : null}
          {sub?.status === 'trialing' && sub.trialEndsAt ? (
            <div className="mt-6 rounded-2xl bg-on-brand/10 p-4">
              <p className="num text-3xl font-bold">{daysLeft}</p>
              <p className="text-sm text-on-brand/80">
                days left in your trial, until {formatDay(sub.trialEndsAt)}
              </p>
            </div>
          ) : sub?.paidUntil ? (
            <p className="mt-6 text-sm text-on-brand/80">Paid until {formatDay(sub.paidUntil)}.</p>
          ) : null}
          <Link
            to="/help?topic=plan"
            className="mt-8 inline-flex items-center gap-2 rounded-xl bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:opacity-90"
          >
            <LifeBuoy className="size-4" /> Ask to change plan
          </Link>
          {supportEmail ? (
            <p className="mt-3 text-xs text-on-brand/70">
              Or write to{' '}
              <a className="underline" href={`mailto:${supportEmail}`}>
                {supportEmail}
              </a>
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
          <Panel title="Usage" subtitle="Bookings count from the first of the month.">
            <div className="flex flex-col gap-5">
              <Meter label="Team members" used={usage.staff} limit={limits.maxStaff} />
              <Meter label="Branches" used={usage.branches} limit={limits.maxBranches} />
              <Meter
                label="Bookings this month"
                used={usage.bookingsThisMonth}
                limit={limits.maxBookingsPerMonth}
              />
            </div>
          </Panel>
          <Panel title="Included">
            <ul className="grid gap-2 sm:grid-cols-2">
              {planFeatureKeys.map((key) => (
                <li
                  key={key}
                  className={`flex items-center gap-2 text-sm ${features[key] ? 'text-ink' : 'text-ink-faint'}`}
                >
                  <span
                    className={`grid size-6 place-items-center rounded-lg ${features[key] ? 'bg-brand text-on-brand' : 'bg-surface-muted'}`}
                  >
                    {features[key] ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Minus className="size-3.5" />
                    )}
                  </span>
                  {planFeatureLabels[key]}
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
};
