import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ArrowRight, Building2, CalendarCheck2, CalendarClock, UsersRound } from 'lucide-react';
import type { Country } from '@platform/contracts';
import { Card, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { countryNames, formatCount, formatDate } from '../../lib/format';
import { StatusBadge } from '../tenants/status-badge';

const StatCard = ({
  icon,
  label,
  value,
  detail,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  detail: string;
}) => (
  <Card className="flex flex-col gap-3 p-5">
    <div className="flex items-center justify-between">
      <p className="text-sm font-medium text-ink-muted">{label}</p>
      <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand-ink">
        {icon}
      </span>
    </div>
    <p className="text-3xl font-bold tracking-tight text-ink">{formatCount(value)}</p>
    <p className="text-sm text-ink-faint">{detail}</p>
  </Card>
);

/** Platform-wide numbers at a glance, plus the newest businesses. */
export const OverviewPage = () => {
  const { api, session } = useSignedIn();
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: () => api.stats() });
  const tenants = useQuery({ queryKey: ['platform', 'tenants', {}], queryFn: () => api.tenants() });

  const firstName = session.admin.name.split(' ')[0] ?? session.admin.name;
  const countries = Object.entries(stats.data?.tenantsByCountry ?? {}) as [Country, number][];
  const busiest = Math.max(1, ...countries.map(([, count]) => count));
  const newest = [...(tenants.data ?? [])]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 5);

  return (
    <>
      <PageHeader title={`Welcome, ${firstName}`} subtitle="Every business on the platform." />

      {stats.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={<Building2 className="size-4" />}
            label="Businesses"
            value={stats.data.tenants.total}
            detail={`${formatCount(stats.data.tenants.active)} active, ${formatCount(stats.data.tenants.suspended)} suspended`}
          />
          <StatCard
            icon={<CalendarCheck2 className="size-4" />}
            label="Bookings today"
            value={stats.data.bookings.today}
            detail={`${formatCount(stats.data.bookings.upcoming)} upcoming in total`}
          />
          <StatCard
            icon={<CalendarClock className="size-4" />}
            label="Bookings, last 30 days"
            value={stats.data.bookings.last30Days}
            detail={`${formatCount(stats.data.tenants.newLast30Days)} new businesses joined`}
          />
          <StatCard
            icon={<UsersRound className="size-4" />}
            label="Clients"
            value={stats.data.clients}
            detail="Across all businesses"
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-[1fr_2fr]">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-ink">Businesses by country</h2>
          {countries.length === 0 ? (
            <p className="text-sm text-ink-muted">No businesses yet.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {countries.map(([country, count]) => (
                <li key={country}>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="text-ink">{countryNames[country]}</span>
                    <span className="font-semibold text-ink">{formatCount(count)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-muted">
                    <div
                      className="h-2 rounded-full bg-gradient-brand"
                      style={{ width: `${(count / busiest) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-ink">Newest businesses</h2>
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
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{tenant.name}</p>
                      <p className="truncate text-sm text-ink-muted">
                        {countryNames[tenant.country]} · joined {formatDate(tenant.createdAt)}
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
