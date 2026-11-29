import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import type { Country } from '@platform/contracts';
import { Avatar, Card, CountUp, Donut, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { countryNames, formatCount, formatDate } from '../../lib/format';
import { StatusBadge } from '../tenants/status-badge';

/** Platform-wide numbers at a glance, plus the newest businesses. */
export const OverviewPage = () => {
  const { api, session } = useSignedIn();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.stats() });
  const tenants = useQuery({ queryKey: ['platform', 'tenants', {}], queryFn: () => api.tenants() });

  const firstName = session.admin.name.split(' ')[0] ?? session.admin.name;
  const countries = Object.entries(stats.data?.tenantsByCountry ?? {}) as [Country, number][];
  const newest = [...(tenants.data ?? [])]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} subtitle="Every business on the platform." />

      {stats.data ? (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] bg-navy text-white lg:grid-cols-4">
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
            <div key={tile.label} className={`p-6 ${i === 0 ? 'bg-blue' : 'bg-navy'}`}>
              <p className="text-sm text-white/75">{tile.label}</p>
              <CountUp
                value={tile.value}
                className="mt-1 block text-[2.5rem] leading-none font-bold"
              />
              <p className="mt-2 text-xs text-sky">{tile.note}</p>
            </div>
          ))}
        </div>
      ) : (
        <Skeleton className="h-36" />
      )}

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
