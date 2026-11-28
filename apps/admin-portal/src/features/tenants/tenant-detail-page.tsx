import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  Ban,
  ExternalLink,
  MessageCircle,
  MessageSquareText,
  RotateCcw,
} from 'lucide-react';
import type { SetTenantStatusInput } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Field,
  Notice,
  PageHeader,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { clientPortalLink } from '../../lib/config';
import {
  actionLabel,
  countryNames,
  formatCount,
  formatDate,
  formatDateTime,
} from '../../lib/format';
import { StatusBadge } from './status-badge';

/** One business: its numbers, owner, messaging set-up, history, and the suspend switch. */
export const TenantDetailPage = () => {
  const { id = '' } = useParams();
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState('');

  const detail = useQuery({ queryKey: ['platform', 'tenant', id], queryFn: () => api.tenant(id) });
  const change = useMutation({
    mutationFn: (input: SetTenantStatusInput) => api.setTenantStatus(id, input),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'tenant', id], next);
      void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
      void queryClient.invalidateQueries({ queryKey: ['platform', 'stats'] });
      setSuspending(false);
      setReason('');
    },
  });

  if (detail.error instanceof ApiRequestError && detail.error.status === 404) {
    return (
      <EmptyState
        title="Business not found"
        body="It may have been removed."
        action={
          <Link to="/businesses" className="font-medium text-brand-ink">
            Back to businesses
          </Link>
        }
      />
    );
  }
  if (!detail.data) return <Skeleton className="h-96" />;
  const tenant = detail.data;

  const suspend = (event: FormEvent) => {
    event.preventDefault();
    change.mutate({ status: 'suspended', reason: reason.trim() });
  };

  const numbers = [
    { label: 'Bookings, last 30 days', value: tenant.bookingsLast30Days },
    { label: 'Bookings in total', value: tenant.bookingsTotal },
    { label: 'Clients', value: tenant.clientsCount },
    { label: 'Services', value: tenant.servicesCount },
    { label: 'Staff', value: tenant.staffCount },
  ];

  return (
    <>
      <Link
        to="/businesses"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All businesses
      </Link>
      <PageHeader
        title={tenant.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={tenant.status} />
            {countryNames[tenant.country]} · {tenant.currency} · {tenant.timezone} · joined{' '}
            {formatDate(tenant.createdAt)}
          </span>
        }
        actions={
          <>
            <a
              href={clientPortalLink(tenant.slug)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-surface px-4 text-sm font-medium text-ink ring-1 ring-line hover:bg-surface-muted"
            >
              <ExternalLink className="size-4" /> Client Portal
            </a>
            {tenant.status === 'active' ? (
              <Button
                key="suspend"
                variant="danger"
                icon={<Ban className="size-4" />}
                onClick={() => setSuspending(true)}
              >
                Suspend
              </Button>
            ) : (
              <Button
                key="reactivate"
                icon={<RotateCcw className="size-4" />}
                loading={change.isPending}
                onClick={() => change.mutate({ status: 'active', reason: null })}
              >
                Reactivate
              </Button>
            )}
          </>
        }
      />

      {tenant.status === 'suspended' ? (
        <div className="mb-4">
          <Notice tone="warn">
            This business is suspended. Its staff cannot sign in to the Business Portal and its
            Client Portal is offline. Bookings already made are kept.
          </Notice>
        </div>
      ) : null}
      {change.error instanceof ApiRequestError && !suspending ? (
        <div className="mb-4">
          <Notice>{change.error.message}</Notice>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {numbers.map((n) => (
          <Card key={n.label} className="p-4">
            <p className="text-2xl font-bold text-ink">{formatCount(n.value)}</p>
            <p className="text-sm text-ink-muted">{n.label}</p>
          </Card>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4 p-5">
          <h2 className="font-semibold text-ink">Owner and set-up</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-ink-muted">Owner</dt>
            <dd className="text-ink">{tenant.owner?.name ?? 'No owner'}</dd>
            <dt className="text-ink-muted">Email</dt>
            <dd className="break-all text-ink">
              {tenant.owner ? (
                <a href={`mailto:${tenant.owner.email}`}>{tenant.owner.email}</a>
              ) : (
                '—'
              )}
            </dd>
            <dt className="text-ink-muted">Link name</dt>
            <dd className="text-ink">{tenant.slug}</dd>
            <dt className="text-ink-muted">Last booking</dt>
            <dd className="text-ink">
              {tenant.lastBookingAt ? formatDateTime(tenant.lastBookingAt) : 'None yet'}
            </dd>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Badge tone={tenant.messaging.whatsapp ? 'good' : 'neutral'}>
              <MessageCircle className="size-3.5" /> WhatsApp{' '}
              {tenant.messaging.whatsapp ? 'connected' : 'not set up'}
            </Badge>
            <Badge tone={tenant.messaging.sms ? 'good' : 'neutral'}>
              <MessageSquareText className="size-3.5" /> SMS{' '}
              {tenant.messaging.sms ? 'connected' : 'not set up'}
            </Badge>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-ink">History</h2>
          {tenant.history.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing recorded yet.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {tenant.history.map((entry, index) => (
                <li key={`${entry.at}-${index}`} className="border-l-2 border-line pl-3 text-sm">
                  <p className="font-medium text-ink">
                    {actionLabel(entry.action)}
                    {entry.by ? (
                      <span className="font-normal text-ink-muted"> by {entry.by}</span>
                    ) : null}
                  </p>
                  {entry.note ? <p className="text-ink">“{entry.note}”</p> : null}
                  <p className="text-ink-faint">{formatDateTime(entry.at)}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Dialog
        open={suspending}
        title={`Suspend ${tenant.name}?`}
        onClose={() => setSuspending(false)}
      >
        <form onSubmit={suspend} className="flex flex-col gap-4">
          <p className="text-ink-muted">
            Staff will be signed out of the Business Portal and the Client Portal will stop taking
            bookings until you reactivate it. No data is deleted.
          </p>
          {change.error instanceof ApiRequestError ? <Notice>{change.error.message}</Notice> : null}
          <Field label="Reason" hint="Saved in the history, e.g. unpaid subscription.">
            {(p) => (
              <Textarea
                {...p}
                required
                minLength={3}
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setSuspending(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={change.isPending}>
              Suspend business
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
};
