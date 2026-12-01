import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { AlarmClock, ArrowRight, LifeBuoy, MessageCircle, TriangleAlert } from 'lucide-react';
import type { Country } from '@platform/contracts';
import {
  Avatar,
  BarChart,
  Card,
  CountUp,
  Donut,
  EmptyState,
  PageHeader,
  Panel,
  Skeleton,
} from '@platform/ui';
import { currencies, money } from '../../lib/money';
import { useSignedIn } from '../../app/session';
import { countryNames, formatCount, formatDate } from '../../lib/format';
import { StatusBadge } from '../tenants/status-badge';

/** Platform-wide numbers at a glance, plus the newest businesses. */
export const OverviewPage = () => {
  const { api, session } = useSignedIn();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.stats() });
  const tenants = useQuery({ queryKey: ['platform', 'tenants', {}], queryFn: () => api.tenants() });

  const billing = useQuery({ queryKey: ['platform', 'billing'], queryFn: () => api.billing() });
  const growth = useQuery({ queryKey: ['platform', 'growth'], queryFn: () => api.growth() });
  const openTickets = useQuery({
    queryKey: ['platform', 'tickets', 'open'],
    queryFn: () => api.tickets({ status: 'open' }),
  });
  const messaging = useQuery({
    queryKey: ['platform', 'messaging-queue'],
    queryFn: () => api.messagingQueue(),
  });
  const waiting = messaging.data ?? [];
  const attention = [
    {
      to: waiting[0] ? `/businesses/${waiting[0].tenantId}?tab=messaging` : '/businesses',
      icon: MessageCircle,
      count: waiting.length,
      label:
        waiting.length === 1
          ? `business wants messaging set up (${waiting[0]?.tenantName ?? ''})`
          : 'businesses want messaging set up',
    },
    {
      to: '/support',
      icon: LifeBuoy,
      count: openTickets.data?.length ?? 0,
      label: 'support requests need a reply',
    },
    {
      to: '/billing',
      icon: AlarmClock,
      count: billing.data?.trialsEndingSoon ?? 0,
      label: 'trials end this week',
    },
    {
      to: '/billing',
      icon: TriangleAlert,
      count: billing.data?.overdue ?? 0,
      label: 'businesses are due for renewal',
    },
  ];

  const firstName = session.admin.name.split(' ')[0] ?? session.admin.name;
  const countries = Object.entries(stats.data?.tenantsByCountry ?? {}) as [Country, number][];
  const newest = [...(tenants.data ?? [])]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} subtitle="Every business on the platform." />

      {stats.data ? (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] bg-line text-ink ring-1 ring-line lg:grid-cols-4">
          {[
            {
              label: 'Businesses',
              value: stats.data.tenants.total,
              note: `${formatCount(stats.data.tenants.active)} active, ${formatCount(stats.data.tenants.suspended)} suspended`,
            },
            {
              label: 'Visits today',
              value: stats.data.bookings.today,
              note: `${formatCount(stats.data.bookings.upcoming)} still to come`,
            },
            {
              label: 'Visits, last 30 days',
              value: stats.data.bookings.last30Days,
              note: `${formatCount(stats.data.tenants.newLast30Days)} new businesses joined`,
            },
            { label: 'Clients', value: stats.data.clients, note: 'Across all businesses' },
          ].map((tile, i) => (
            <div key={tile.label} className={`p-6 ${i === 0 ? 'bg-accent-soft' : 'bg-surface'}`}>
              <p className="text-sm text-ink-muted">{tile.label}</p>
              <CountUp
                value={tile.value}
                className="mt-1 block text-[2.5rem] leading-none font-bold"
              />
              <p className="mt-2 text-xs text-brand-ink">{tile.note}</p>
            </div>
          ))}
        </div>
      ) : (
        <Skeleton className="h-36" />
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="New businesses" subtitle="Joined per month, last six months">
          {growth.data ? (
            <BarChart
              ariaLabel="New businesses per month"
              data={growth.data.map((g) => ({
                label: new Intl.DateTimeFormat(undefined, { month: 'short' }).format(
                  new Date(`${g.month}-01T00:00:00Z`),
                ),
                value: g.n,
              }))}
              emphasis={growth.data.length - 1}
              height={200}
              tickEvery={1}
            />
          ) : (
            <Skeleton className="h-52" />
          )}
        </Panel>
        <div className="flex flex-col gap-6">
          <Link
            to="/billing"
            className="block rounded-[var(--radius-panel)] bg-panel p-6 text-ink transition-transform hover:-translate-y-0.5"
          >
            <p className="flex items-center justify-between text-sm text-brand-ink">
              Monthly revenue <ArrowRight className="size-4" />
            </p>
            <div className="mt-3 flex flex-col gap-1">
              {currencies.map((c) => (
                <p key={c} className="num text-2xl font-bold">
                  {money(billing.data?.mrr[c] ?? 0, c)}
                  <span className="ml-2 font-sans text-xs font-medium tracking-normal text-ink-muted">
                    {c}
                  </span>
                </p>
              ))}
            </div>
          </Link>
          <Card className="divide-y divide-line">
            {attention.map(({ to, icon: Icon, count, label }) => (
              <Link
                key={label}
                to={to}
                className="flex items-center gap-3 px-5 py-3.5 hover:bg-surface-muted"
              >
                <span
                  className={`grid size-9 place-items-center rounded-xl ${count ? 'bg-blue text-white' : 'bg-surface-muted text-ink-faint'}`}
                >
                  <Icon className="size-4" />
                </span>
                <span className="num text-xl font-bold text-ink">{count}</span>
                <span className="text-sm text-ink-muted">{label}</span>
              </Link>
            ))}
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="p-6">
          <h2 className="mb-5 text-[17px] font-semibold text-ink">Businesses by country</h2>
          {countries.every(([, count]) => count === 0) ? (
            <p className="text-sm text-ink-muted">No businesses yet.</p>
          ) : (
            <Donut
              ariaLabel="Businesses by country"
              data={countries.map(([country, count]) => ({
                label: countryNames[country],
                value: count,
              }))}
              centre={<CountUp value={stats.data?.tenants.total ?? 0} />}
              centreLabel="businesses"
            />
          )}
        </Card>

        <Card className="p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-ink">Newest businesses</h2>
            <Link
              to="/businesses"
              className="flex items-center gap-1 text-sm font-medium text-brand-ink"
            >
              See all <ArrowRight className="size-4" />
            </Link>
          </div>
          {!tenants.data ? (
            <Skeleton className="h-40" />
          ) : newest.length === 0 ? (
            <EmptyState
              title="No businesses yet"
              body="Businesses appear here as soon as they sign up."
            />
          ) : (
            <ul className="divide-y divide-line">
              {newest.map((tenant) => (
                <li key={tenant.id}>
                  <Link
                    to={`/businesses/${tenant.id}`}
                    className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-muted"
                  >
                    <Avatar name={tenant.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{tenant.name}</p>
                      <p className="truncate text-sm text-ink-muted">
                        {countryNames[tenant.country]}, joined {formatDate(tenant.createdAt)}
                      </p>
                    </div>
                    <StatusBadge status={tenant.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
};
