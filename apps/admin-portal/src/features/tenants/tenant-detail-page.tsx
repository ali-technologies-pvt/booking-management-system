import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  ArrowLeft,
  Ban,
  ExternalLink,
  LifeBuoy,
  LogIn,
  MessageCircle,
  MessageSquareText,
  RotateCcw,
} from 'lucide-react';
import type { SetTenantStatusInput, TenantDetail } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  CountUp,
  Dialog,
  EmptyState,
  Field,
  Notice,
  PageHeader,
  Panel,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { PlanBadge, Tabs } from '../../components/bits';
import { clientPortalLink, config } from '../../lib/config';
import { actionLabel, countryNames, formatDate, formatDateTime } from '../../lib/format';
import { Conversation, ticketLabel, ticketTone } from '../support/support-page';
import { StatusBadge } from './status-badge';
import { TenantManageTab } from './tenant-manage-tab';
import { TenantPlanTab } from './tenant-plan-tab';
import { TenantTeamTab } from './tenant-team-tab';
import { TenantMessagingTab } from './tenant-messaging-tab';

type Tab = 'overview' | 'plan' | 'team' | 'messaging' | 'support' | 'manage';

/** One business: numbers, plan and billing, its people, support and the controls. */
export const TenantDetailPage = () => {
  const { id = '' } = useParams();
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab | null) ?? 'overview';
  const [dialog, setDialog] = useState<'suspend' | 'impersonate' | null>(null);
  const [reason, setReason] = useState('');

  const detail = useQuery({ queryKey: ['platform', 'tenant', id], queryFn: () => api.tenant(id) });
  const tickets = useQuery({
    queryKey: ['platform', 'tickets', 'tenant', id],
    queryFn: () => api.tickets({ tenantId: id }),
  });
  const change = useMutation({
    mutationFn: (input: SetTenantStatusInput) => api.setTenantStatus(id, input),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'tenant', id], next);
      void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
      void queryClient.invalidateQueries({ queryKey: ['platform', 'stats'] });
      setDialog(null);
      setReason('');
    },
  });
  const impersonate = useMutation({
    mutationFn: () => api.impersonate(id, { reason: reason.trim() }),
    onSuccess: (session) => {
      const url = `${config.businessPortalUrl.replace(/\/+$/, '')}/#support-session=${encodeURIComponent(JSON.stringify(session))}`;
      window.open(url, '_blank', 'noopener');
      setDialog(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['platform', 'audit'] });
    },
  });

  if (detail.error instanceof ApiRequestError && detail.error.status === 404) {
    return (
      <EmptyState
        title="Business not found"
        body="It may have been deleted."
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
  const openTickets = tickets.data?.filter((t) => t.status === 'open').length ?? 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (dialog === 'suspend') change.mutate({ status: 'suspended', reason: reason.trim() });
    else impersonate.mutate();
  };
  const dialogError = dialog === 'suspend' ? change.error : impersonate.error;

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
            {tenant.plan ? <PlanBadge name={tenant.plan.name} status={tenant.plan.status} /> : null}
            <span>
              {countryNames[tenant.country]}, {tenant.timezone}. Joined{' '}
              {formatDate(tenant.createdAt)}.
            </span>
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
              <ExternalLink className="size-4" /> Booking page
            </a>
            <Button
              variant="secondary"
              icon={<LogIn className="size-4" />}
              disabled={tenant.status !== 'active'}
              onClick={() => setDialog('impersonate')}
            >
              Sign in as business
            </Button>
            {tenant.status === 'active' ? (
              <Button
                key="suspend"
                variant="danger"
                icon={<Ban className="size-4" />}
                onClick={() => setDialog('suspend')}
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
            This business is suspended. Its staff cannot sign in and its booking page is offline.
            Nothing has been deleted.
          </Notice>
        </div>
      ) : null}

      <Tabs
        value={tab}
        onChange={(next) => setParams(next === 'overview' ? {} : { tab: next })}
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'plan', label: 'Plan and billing' },
          { value: 'team', label: 'Team' },
          { value: 'messaging', label: 'Messaging' },
          { value: 'support', label: 'Support', count: openTickets },
          { value: 'manage', label: 'Manage' },
        ]}
      />

      {tab === 'overview' ? <OverviewTab tenant={tenant} /> : null}
      {tab === 'plan' ? <TenantPlanTab tenant={tenant} /> : null}
      {tab === 'team' ? <TenantTeamTab tenantId={tenant.id} /> : null}
      {tab === 'messaging' ? <TenantMessagingTab tenantId={tenant.id} /> : null}
      {tab === 'support' ? <SupportTab tenantId={tenant.id} /> : null}
      {tab === 'manage' ? <TenantManageTab tenant={tenant} /> : null}

      <Dialog
        open={dialog !== null}
        title={dialog === 'suspend' ? `Suspend ${tenant.name}?` : `Sign in as ${tenant.name}`}
        onClose={() => setDialog(null)}
      >
        <form onSubmit={submit} className="flex flex-col gap-4">
          <p className="text-ink-muted">
            {dialog === 'suspend'
              ? 'Staff will be signed out and the booking page will stop taking bookings until you reactivate it. No data is deleted.'
              : `Opens their Business Portal in a new tab as the owner, ${tenant.owner?.name ?? 'the owner'}, for one hour. A banner shows it is you, and it is written to their history.`}
          </p>
          {dialogError instanceof ApiRequestError ? <Notice>{dialogError.message}</Notice> : null}
          <Field
            label="Reason"
            hint={
              dialog === 'suspend'
                ? 'Saved in the history, e.g. unpaid subscription.'
                : 'Saved in the audit log, e.g. owner asked for help with services.'
            }
          >
            {(p) => (
              <Textarea
                {...p}
                required
                minLength={3}
                maxLength={dialog === 'suspend' ? 300 : 200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            {dialog === 'suspend' ? (
              <Button type="submit" variant="danger" loading={change.isPending}>
                Suspend business
              </Button>
            ) : (
              <Button
                type="submit"
                icon={<LogIn className="size-4" />}
                loading={impersonate.isPending}
              >
                Open their portal
              </Button>
            )}
          </div>
        </form>
      </Dialog>
    </>
  );
};

const OverviewTab = ({ tenant }: { tenant: TenantDetail }) => {
  const { api } = useSignedIn();
  const activity = useQuery({
    queryKey: ['platform', 'audit', 'tenant', tenant.id],
    queryFn: () => api.audit({ tenantId: tenant.id }),
  });
  const numbers = [
    { label: 'Bookings, last 30 days', value: tenant.bookingsLast30Days },
    { label: 'Bookings in total', value: tenant.bookingsTotal },
    { label: 'Clients', value: tenant.clientsCount },
    { label: 'Services', value: tenant.servicesCount },
    { label: 'Team', value: tenant.staffCount },
  ];

  return (
    <>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] bg-line text-ink ring-1 ring-line sm:grid-cols-3 lg:grid-cols-5">
        {numbers.map((n, i) => (
          <div key={n.label} className={`p-5 ${i === 0 ? 'bg-accent-soft' : 'bg-surface'}`}>
            <CountUp value={n.value} className="block text-3xl leading-none font-bold" />
            <p className="mt-2 text-sm text-ink-muted">{n.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="Owner and set-up">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
            <dt className="text-ink-muted">Owner</dt>
            <dd className="text-ink">{tenant.owner?.name ?? 'No owner'}</dd>
            <dt className="text-ink-muted">Email</dt>
            <dd className="break-all text-ink">
              {tenant.owner ? (
                <a href={`mailto:${tenant.owner.email}`}>{tenant.owner.email}</a>
              ) : (
                'None'
              )}
            </dd>
            <dt className="text-ink-muted">Web address</dt>
            <dd className="text-ink">{tenant.slug}</dd>
            <dt className="text-ink-muted">Currency</dt>
            <dd className="text-ink">{tenant.currency}</dd>
            <dt className="text-ink-muted">Last booking</dt>
            <dd className="text-ink">
              {tenant.lastBookingAt ? formatDateTime(tenant.lastBookingAt) : 'None yet'}
            </dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <Badge tone={tenant.messaging.whatsapp ? 'good' : 'neutral'}>
              <MessageCircle className="size-3.5" /> WhatsApp{' '}
              {tenant.messaging.whatsapp ? 'connected' : 'not set up'}
            </Badge>
            <Badge tone={tenant.messaging.sms ? 'good' : 'neutral'}>
              <MessageSquareText className="size-3.5" /> SMS{' '}
              {tenant.messaging.sms ? 'connected' : 'not set up'}
            </Badge>
          </div>
        </Panel>

        <Panel title="Activity" subtitle="Sign-ins and every change the platform team made.">
          {!activity.data ? (
            <Skeleton className="h-40" />
          ) : activity.data.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing recorded yet.</p>
          ) : (
            <ol className="flex max-h-96 flex-col gap-3 overflow-y-auto">
              {activity.data.slice(0, 30).map((entry) => (
                <li key={entry.id} className="border-l-2 border-blue/40 pl-3 text-sm">
                  <p className="font-semibold text-ink">
                    {actionLabel(entry.action)}
                    {entry.actorName ? (
                      <span className="font-normal text-ink-muted"> by {entry.actorName}</span>
                    ) : null}
                  </p>
                  {entry.note ? <p className="text-ink">{entry.note}</p> : null}
                  <p className="text-ink-faint">{formatDateTime(entry.at)}</p>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
};

const SupportTab = ({ tenantId }: { tenantId: string }) => {
  const { api } = useSignedIn();
  const tickets = useQuery({
    queryKey: ['platform', 'tickets', 'tenant', tenantId],
    queryFn: () => api.tickets({ tenantId }),
  });
  const [selected, setSelected] = useState<string | null>(null);
  if (!tickets.data) return <Skeleton className="h-60" />;
  if (tickets.data.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<LifeBuoy className="size-5" />}
          title="No support requests"
          body="When this business asks for help from its portal, the conversation shows here."
        />
      </Card>
    );
  }
  const current = selected ?? tickets.data[0]?.id ?? null;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="overflow-hidden">
        <ul className="divide-y divide-line">
          {tickets.data.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setSelected(t.id)}
                className={`flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-surface-muted ${current === t.id ? 'bg-surface-muted' : ''}`}
              >
                <span className="truncate font-semibold text-ink">{t.subject}</span>
                <span className="flex items-center gap-2 text-xs text-ink-faint">
                  <Badge tone={ticketTone[t.status]}>{ticketLabel[t.status]}</Badge>
                  {formatDateTime(t.updatedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {current ? <Conversation key={current} id={current} /> : null}
    </div>
  );
};
