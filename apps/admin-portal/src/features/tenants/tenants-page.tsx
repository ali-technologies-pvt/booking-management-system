import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Building2, Plus, Search } from 'lucide-react';
import type { Country, TenantListQuery, TenantStatus } from '@platform/contracts';
import { Button, Card, EmptyState, Input, PageHeader, Select, Skeleton } from '@platform/ui';
import { PlanBadge } from '../../components/bits';
import { CreateTenantDialog } from './create-tenant-dialog';
import { useSignedIn } from '../../app/session';
import { countryNames, formatCount, formatDate } from '../../lib/format';
import { StatusBadge } from './status-badge';

/** Waits until typing pauses so we do not search on every key press. */
const useDebounced = (value: string, ms = 250) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
};

/** Every business, searchable by name or link name. */
export const TenantsPage = () => {
  const { api } = useSignedIn();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<TenantStatus | ''>('');
  const [country, setCountry] = useState<Country | ''>('');
  const settled = useDebounced(search.trim());
  const [creating, setCreating] = useState(false);

  const query: TenantListQuery = {
    ...(settled ? { search: settled } : {}),
    ...(status ? { status } : {}),
    ...(country ? { country } : {}),
  };
  const tenants = useQuery({
    queryKey: ['platform', 'tenants', query],
    queryFn: () => api.tenants(query),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Businesses"
        subtitle={tenants.data ? `${formatCount(tenants.data.length)} shown` : 'Loading…'}
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setCreating(true)}>
            New business
          </Button>
        }
      />
      <CreateTenantDialog open={creating} onClose={() => setCreating(false)} />

      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_180px_180px]">
        <label className="relative">
          <span className="sr-only">Search businesses</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
          <Input
            className="pl-10"
            placeholder="Search by name or link name"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Select
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as TenantStatus | '')}
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </Select>
        <Select
          aria-label="Country"
          value={country}
          onChange={(e) => setCountry(e.target.value as Country | '')}
        >
          <option value="">All countries</option>
          {(Object.keys(countryNames) as Country[]).map((code) => (
            <option key={code} value={code}>
              {countryNames[code]}
            </option>
          ))}
        </Select>
      </div>

      <Card className="overflow-hidden">
        {!tenants.data ? (
          <Skeleton className="m-4 h-64" />
        ) : tenants.data.length === 0 ? (
          <EmptyState
            icon={<Building2 className="size-5" />}
            title="No businesses match"
            body="Try another search or clear the filters."
          />
        ) : (
          <>
            {/* Table on wide screens. */}
            <table className="hidden w-full text-left text-sm md:table">
              <thead className="bg-surface-muted text-ink-muted">
                <tr>
                  <th className="px-5 py-3 font-medium">Business</th>
                  <th className="px-5 py-3 font-medium">Owner</th>
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-5 py-3 text-right font-medium">Staff</th>
                  <th className="px-5 py-3 text-right font-medium">Bookings (30 days)</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tenants.data.map((tenant) => (
                  <tr key={tenant.id} className="hover:bg-surface-muted">
                    <td className="px-5 py-3">
                      <Link
                        to={`/businesses/${tenant.id}`}
                        className="font-medium text-ink hover:text-brand-ink"
                      >
                        {tenant.name}
                      </Link>
                      <p className="text-ink-faint">
                        {tenant.slug}, joined {formatDate(tenant.createdAt)}
                      </p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-ink">{tenant.owner?.name ?? 'No owner'}</p>
                      <p className="text-ink-faint">{tenant.owner?.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      {tenant.plan ? (
                        <PlanBadge name={tenant.plan.name} status={tenant.plan.status} />
                      ) : (
                        <span className="text-ink-faint">No plan</span>
                      )}
                      <p className="mt-1 text-ink-faint">{countryNames[tenant.country]}</p>
                    </td>
                    <td className="px-5 py-3 text-right text-ink">
                      {formatCount(tenant.staffCount)}
                    </td>
                    <td className="px-5 py-3 text-right text-ink">
                      {formatCount(tenant.bookingsLast30Days)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={tenant.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Cards on phones. */}
            <ul className="divide-y divide-line md:hidden">
              {tenants.data.map((tenant) => (
                <li key={tenant.id}>
                  <Link
                    to={`/businesses/${tenant.id}`}
                    className="flex items-center gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{tenant.name}</p>
                      <p className="truncate text-sm text-ink-muted">
                        {tenant.owner?.email ?? 'No owner'}, {countryNames[tenant.country]}
                      </p>
                      <p className="text-sm text-ink-faint">
                        {formatCount(tenant.bookingsLast30Days)} bookings in 30 days
                      </p>
                    </div>
                    <StatusBadge status={tenant.status} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </>
  );
};
