import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { AlarmClock, Receipt, TriangleAlert } from 'lucide-react';
import { billingMethodLabels, type Currency } from '@platform/contracts';
import {
  BarChart,
  Card,
  ChartArt,
  CountUp,
  Donut,
  EmptyState,
  PageHeader,
  Panel,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { subscriptionLabels } from '../../components/bits';
import { formatDate } from '../../lib/format';
import { compactMoney, currencies, money } from '../../lib/money';

const monthName = (key: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(`${key}-01T00:00:00Z`));

/** Money the platform makes: recurring revenue, payments and who needs chasing. */
export const BillingPage = () => {
  const { api } = useSignedIn();
  const billing = useQuery({ queryKey: ['platform', 'billing'], queryFn: () => api.billing() });
  const payments = useQuery({
    queryKey: ['platform', 'payments'],
    queryFn: () => api.payments(),
  });
  const [picked, setPicked] = useState<Currency | null>(null);

  if (!billing.data) return <Skeleton className="h-[32rem]" />;
  const b = billing.data;
  const paying = b.counts.active ?? 0;
  // Open on the currency that actually has money in it.
  const busiest =
    currencies
      .map((c) => ({ c, total: b.monthly.reduce((sum, m) => sum + (m.totals[c] ?? 0), 0) }))
      .sort((x, y) => y.total - x.total)[0]?.c ?? 'USD';
  const currency = picked ?? busiest;

  return (
    <>
      <PageHeader
        title="Billing"
        subtitle="Monthly revenue from paying businesses, kept per currency so nothing is guessed."
      />

      <div className="grid gap-px overflow-hidden rounded-[var(--radius-panel)] bg-line text-ink ring-1 ring-line sm:grid-cols-3">
        {currencies.map((c, i) => (
          <div key={c} className={`p-6 ${i === 0 ? 'bg-accent-soft' : 'bg-surface'}`}>
            <p className="text-sm text-ink-muted">Monthly revenue, {c}</p>
            <CountUp
              value={(b.mrr[c] ?? 0) / 100}
              format={(n) => money(Math.round(n) * 100, c)}
              className="mt-1 block text-[2.5rem] leading-none font-bold"
            />
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="grid size-11 place-items-center rounded-2xl bg-brand-accent text-on-accent">
            <Receipt className="size-5" />
          </div>
          <div>
            <p className="num text-2xl font-bold text-ink">{paying}</p>
            <p className="text-sm text-ink-muted">Paying businesses</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="grid size-11 place-items-center rounded-2xl bg-blue text-white">
            <AlarmClock className="size-5" />
          </div>
          <div>
            <p className="num text-2xl font-bold text-ink">{b.trialsEndingSoon}</p>
            <p className="text-sm text-ink-muted">Trials ending this week</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div
            className={`grid size-11 place-items-center rounded-2xl ${b.overdue ? 'bg-warn text-white' : 'bg-surface-muted text-ink-faint'}`}
          >
            <TriangleAlert className="size-5" />
          </div>
          <div>
            <p className="num text-2xl font-bold text-ink">{b.overdue}</p>
            <p className="text-sm text-ink-muted">Due for renewal</p>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel
          title="Payments received"
          subtitle="Last six months"
          action={
            <Segmented
              label="Currency"
              value={currency}
              onChange={setPicked}
              options={currencies.map((c) => ({ value: c, label: c }))}
            />
          }
        >
          <BarChart
            ariaLabel={`Payments received in ${currency}, last six months`}
            data={b.monthly.map((m) => ({
              label: monthName(m.month),
              value: m.totals[currency] ?? 0,
            }))}
            emphasis={b.monthly.length - 1}
            format={(n) => compactMoney(n, currency)}
            height={220}
            tickEvery={1}
          />
        </Panel>
        <Panel title="Businesses by plan status">
          <Donut
            ariaLabel="Businesses by plan status"
            data={(['active', 'trialing', 'past_due', 'cancelled'] as const).map((s) => ({
              label: subscriptionLabels[s],
              value: b.counts[s] ?? 0,
            }))}
            centre={
              <CountUp value={Object.values(b.counts).reduce((sum, n) => sum + (n ?? 0), 0)} />
            }
            centreLabel="on a plan"
          />
        </Panel>
      </div>

      <Panel title="All payments" className="mt-6">
        {!payments.data ? (
          <Skeleton className="h-40" />
        ) : payments.data.length === 0 ? (
          <EmptyState
            art={<ChartArt />}
            title="No payments yet"
            body="Record a payment from a business's Plan tab when it pays you."
          />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-ink-faint">
                <tr>
                  <th className="px-5 py-2 font-medium sm:px-6">Date</th>
                  <th className="px-5 py-2 font-medium">Business</th>
                  <th className="px-5 py-2 font-medium">Method</th>
                  <th className="px-5 py-2 font-medium">Covers</th>
                  <th className="px-5 py-2 text-right font-medium sm:px-6">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {payments.data.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-muted">
                    <td className="px-5 py-3 text-ink-muted sm:px-6">{formatDate(p.paidAt)}</td>
                    <td className="px-5 py-3">
                      <Link
                        to={`/businesses/${p.tenantId}`}
                        className="font-semibold text-ink hover:text-brand-ink"
                      >
                        {p.tenantName}
                      </Link>
                      {p.reference ? <p className="text-ink-faint">Ref {p.reference}</p> : null}
                    </td>
                    <td className="px-5 py-3 text-ink">{billingMethodLabels[p.method]}</td>
                    <td className="px-5 py-3 text-ink">
                      {p.months} {p.months === 1 ? 'month' : 'months'}
                    </td>
                    <td className="num px-5 py-3 text-right text-base font-bold text-ink sm:px-6">
                      {money(p.amountMinor, p.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
};
