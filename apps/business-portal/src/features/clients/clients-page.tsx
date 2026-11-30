import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Mail, Phone, Search } from 'lucide-react';
import { formatDay, formatMoney, formatTime } from '@platform/sdk';
import {
  Avatar,
  Badge,
  Card,
  CountUp,
  Dialog,
  EmptyState,
  Input,
  PageHeader,
  PeopleArt,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { statusLabel } from '../today/appointment-row';
import { OnlineAccounts } from './online-accounts';

/** Waits until typing pauses so we do not search on every key press. */
const useDebounced = (value: string, ms = 250) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
};

const ClientDetail = ({ id }: { id: string }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const detail = useQuery({ queryKey: ['client', id], queryFn: () => api.client(id) });

  if (!detail.data) return <Skeleton className="h-48" />;
  const client = detail.data;
  const visits = client.appointments.filter(
    (a) => a.status === 'completed' || a.status === 'checked_in',
  );
  const spent = visits.reduce((sum, a) => sum + a.priceMinor, 0);
  const noShows = client.appointments.filter((a) => a.status === 'no_show').length;
  const history = [...client.appointments].sort(
    (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <Avatar name={client.name} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold text-ink">{client.name}</p>
          <p className="flex items-center gap-1.5 text-sm text-ink-muted">
            <Phone className="size-3.5" />
            <a href={`tel:${client.phone}`}>{client.phone}</a>
          </p>
          <p className="flex items-center gap-1.5 text-sm text-ink-muted">
            <Mail className="size-3.5" />
            <a href={`mailto:${client.email}`} className="truncate">
              {client.email}
            </a>
          </p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Visits', value: String(visits.length) },
          { label: 'Spent', value: formatMoney(spent, business.currency) },
          { label: 'No-shows', value: String(noShows) },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl bg-surface-muted p-3">
            <p className="num text-xl font-bold text-ink">{s.value}</p>
            <p className="text-xs text-ink-faint">{s.label}</p>
          </div>
        ))}
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">History</h3>
        {history.length === 0 ? (
          <p className="text-sm text-ink-faint">No appointments yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line/70">
            {history.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {a.service.name}
                    {a.service.packageName ? `, ${a.service.packageName}` : null}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {formatDay(a.startsAt, business.timezone, business.country)},{' '}
                    {formatTime(a.startsAt, business.timezone, business.country)}, with{' '}
                    {a.staff.displayName}
                  </p>
                </div>
                <Badge tone={statusLabel[a.status].tone}>{statusLabel[a.status].label}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const shortDate = (iso: string | null, timeZone: string, country: 'US' | 'GB' | 'PK') =>
  iso
    ? new Intl.DateTimeFormat(country === 'US' ? 'en-US' : 'en-GB', {
        timeZone,
        day: 'numeric',
        month: 'short',
        year: Date.parse(iso) < Date.now() - 300 * 864e5 ? 'numeric' : undefined,
      }).format(new Date(iso))
    : null;

/** Everyone who has booked, searchable by name, phone or email, with how often they come. */
export const ClientsPage = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const [search, setSearch] = useState('');
  // ?open=<id> opens one client straight away, e.g. from the dashboard's best clients.
  const [params] = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(() => params.get('open'));
  const term = useDebounced(search.trim());
  const clients = useQuery({
    queryKey: ['clients', term],
    queryFn: () => api.clients(term || undefined),
    placeholderData: keepPreviousData,
  });
  const rows = clients.data ?? [];
  const [monthAgo] = useState(() => Date.now() - 30 * 864e5);
  const newThisMonth = rows.filter((c) => Date.parse(c.createdAt) >= monthAgo).length;
  const returning = rows.filter((c) => c.visits >= 2).length;
  const booked = rows.filter((c) => c.nextVisitAt).length;
  const [view, setView] = useState<'all' | 'accounts'>('all');

  const header = (
    <>
      <PageHeader
        title="Clients"
        subtitle="Everyone who has booked with you. Added automatically on their first booking."
        actions={
          <Segmented
            label="Show"
            value={view}
            onChange={setView}
            options={[
              { value: 'all', label: 'All clients' },
              { value: 'accounts', label: 'Online accounts' },
            ]}
          />
        }
      />
    </>
  );
  if (view === 'accounts') {
    return (
      <>
        {header}
        <OnlineAccounts />
      </>
    );
  }

  return (
    <>
      {header}

      {!term && rows.length > 0 ? (
        <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line sm:grid-cols-4">
          {[
            {
              label: 'Clients',
              value: rows.length,
              note: rows.length >= 100 ? 'Most recent 100' : 'In total',
            },
            { label: 'New this month', value: newThisMonth, note: 'First booked in 30 days' },
            { label: 'Coming back', value: returning, note: 'Two or more visits' },
            { label: 'Booked ahead', value: booked, note: 'Have a visit coming up' },
          ].map((stat) => (
            <div key={stat.label} className="bg-surface p-5">
              <p className="text-sm text-ink-muted">{stat.label}</p>
              <CountUp value={stat.value} className="mt-1 block text-3xl font-bold text-ink" />
              <p className="mt-1 text-xs text-ink-faint">{stat.note}</p>
            </div>
          ))}
        </div>
      ) : null}

      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-faint" />
        <Input
          type="search"
          aria-label="Search clients"
          placeholder="Search by name, phone or email"
          className="pl-10"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <Card className="overflow-hidden">
        {clients.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            art={<PeopleArt />}
            title={term ? 'No one matches that search' : 'No clients yet'}
            body={
              term
                ? 'Try part of their name or the last digits of their phone.'
                : 'Clients appear here after their first booking.'
            }
          />
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs text-ink-faint">
              <tr>
                <th className="px-5 py-3 font-semibold">Client</th>
                <th className="hidden px-3 py-3 font-semibold md:table-cell">Phone</th>
                <th className="px-3 py-3 text-right font-semibold">Visits</th>
                <th className="hidden px-3 py-3 text-right font-semibold sm:table-cell">Spent</th>
                <th className="hidden px-3 py-3 font-semibold lg:table-cell">Last visit</th>
                <th className="hidden px-5 py-3 font-semibold lg:table-cell">Next visit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((client) => (
                <tr
                  key={client.id}
                  tabIndex={0}
                  onClick={() => setOpenId(client.id)}
                  onKeyDown={(e) => (e.key === 'Enter' ? setOpenId(client.id) : undefined)}
                  className="cursor-pointer transition-colors hover:bg-surface-muted/70 focus:bg-surface-muted focus:outline-none"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={client.name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-ink">{client.name}</p>
                        <p className="truncate text-xs text-ink-faint">{client.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="num hidden px-3 py-3 text-ink-muted md:table-cell">
                    {client.phone}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <span className="num font-semibold text-ink">{client.visits}</span>
                  </td>
                  <td className="num hidden px-3 py-3 text-right font-semibold text-ink sm:table-cell">
                    {formatMoney(client.spentMinor, business.currency)}
                  </td>
                  <td className="hidden px-3 py-3 text-ink-muted lg:table-cell">
                    {shortDate(client.lastVisitAt, business.timezone, business.country) ?? (
                      <span className="text-ink-faint">None yet</span>
                    )}
                  </td>
                  <td className="hidden px-5 py-3 lg:table-cell">
                    {client.nextVisitAt ? (
                      <Badge tone="brand">
                        {shortDate(client.nextVisitAt, business.timezone, business.country)}
                      </Badge>
                    ) : (
                      <span className="text-ink-faint">Not booked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Dialog open={openId !== null} title="Client" onClose={() => setOpenId(null)}>
        {openId ? <ClientDetail id={openId} /> : null}
      </Dialog>
    </>
  );
};
