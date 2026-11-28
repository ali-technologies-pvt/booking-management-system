import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Mail, Phone, Search, UserRound } from 'lucide-react';
import { formatDay, formatMoney, formatTime } from '@platform/sdk';
import { Avatar, Badge, Card, EmptyState, Input, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { Dialog } from '../../components/dialog';
import { statusLabel } from '../today/appointment-row';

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
            <p className="text-lg font-bold text-ink">{s.value}</p>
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
                  <p className="truncate text-sm font-medium text-ink">{a.service.name}</p>
                  <p className="text-xs text-ink-faint">
                    {formatDay(a.startsAt, business.timezone, business.country)},{' '}
                    {formatTime(a.startsAt, business.timezone, business.country)} ·{' '}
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

/** Everyone who has booked, searchable by name, phone or email. */
export const ClientsPage = () => {
  const { api } = useSignedIn();
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const term = useDebounced(search.trim());
  const clients = useQuery({
    queryKey: ['clients', term],
    queryFn: () => api.clients(term || undefined),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle="Everyone who has booked with you. Added automatically on their first booking."
      />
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

      <Card className="p-2">
        {clients.isPending ? (
          <div className="flex flex-col gap-2 p-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14" />
            ))}
          </div>
        ) : (clients.data ?? []).length === 0 ? (
          <EmptyState
            icon={<UserRound />}
            title={term ? 'No one matches that search' : 'No clients yet'}
            body={
              term
                ? 'Try part of their name or the last digits of their phone.'
                : 'Clients appear here after their first booking.'
            }
          />
        ) : (
          <ul className="flex flex-col">
            {(clients.data ?? []).map((client) => (
              <li key={client.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(client.id)}
                  className="flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-surface-muted"
                >
                  <Avatar name={client.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{client.name}</p>
                    <p className="truncate text-sm text-ink-faint">
                      {client.phone} · {client.email}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={openId !== null} title="Client" onClose={() => setOpenId(null)}>
        {openId ? <ClientDetail id={openId} /> : null}
      </Dialog>
    </>
  );
};
