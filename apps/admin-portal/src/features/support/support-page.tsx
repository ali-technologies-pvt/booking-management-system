import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { ArrowLeft, LifeBuoy, Send } from 'lucide-react';
import type { TicketStatus } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Notice,
  PageHeader,
  Segmented,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { formatDateTime } from '../../lib/format';

type Filter = TicketStatus | 'all';

export const ticketTone = { open: 'brand', waiting: 'warn', closed: 'neutral' } as const;
export const ticketLabel: Record<TicketStatus, string> = {
  open: 'Needs reply',
  waiting: 'Waiting on business',
  closed: 'Closed',
};

/** Questions from businesses. Open tickets need the platform team; waiting ones need the business. */
export const SupportPage = () => {
  const { api } = useSignedIn();
  const [filter, setFilter] = useState<Filter>('open');
  const [params, setParams] = useSearchParams();
  const selected = params.get('ticket');

  const tickets = useQuery({
    queryKey: ['platform', 'tickets', filter],
    queryFn: () => api.tickets(filter === 'all' ? {} : { status: filter }),
  });

  return (
    <>
      <PageHeader title="Support" subtitle="Conversations with businesses on the platform." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={clsx(selected && 'hidden lg:block')}>
          <div className="mb-3">
            <Segmented
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'open', label: 'Needs reply' },
                { value: 'waiting', label: 'Waiting' },
                { value: 'closed', label: 'Closed' },
                { value: 'all', label: 'All' },
              ]}
            />
          </div>
          <Card className="overflow-hidden">
            {!tickets.data ? (
              <Skeleton className="m-4 h-48" />
            ) : tickets.data.length === 0 ? (
              <EmptyState
                icon={<LifeBuoy className="size-5" />}
                title={filter === 'open' ? 'Inbox zero' : 'Nothing here'}
                body="Businesses open tickets from Help in their portal."
              />
            ) : (
              <ul className="divide-y divide-line">
                {tickets.data.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setParams({ ticket: t.id })}
                      className={clsx(
                        'flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors hover:bg-surface-muted',
                        selected === t.id && 'bg-surface-muted',
                      )}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate font-semibold text-ink">{t.subject}</span>
                        {t.priority === 'high' ? <Badge tone="bad">Urgent</Badge> : null}
                      </span>
                      <span className="truncate text-sm text-ink-muted">
                        {t.tenantName}: {t.lastMessage}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-ink-faint">
                        <Badge tone={ticketTone[t.status]}>{ticketLabel[t.status]}</Badge>
                        {formatDateTime(t.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className={clsx(!selected && 'hidden lg:block')}>
          {selected ? (
            <Conversation id={selected} onBack={() => setParams({})} />
          ) : (
            <Card className="grid min-h-80 place-items-center p-8 text-center text-ink-faint">
              Pick a conversation to read it.
            </Card>
          )}
        </div>
      </div>
    </>
  );
};

export const Conversation = ({ id, onBack }: { id: string; onBack?: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const ticket = useQuery({
    queryKey: ['platform', 'ticket', id],
    queryFn: () => api.ticket(id),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['platform', 'tickets'] });
  const reply = useMutation({
    mutationFn: (status?: TicketStatus) => api.replyToTicket(id, { body, status }),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'ticket', id], next);
      setBody('');
      refresh();
    },
  });
  const setStatus = useMutation({
    mutationFn: (status: TicketStatus) => api.setTicketStatus(id, status),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'ticket', id], next);
      refresh();
    },
  });

  if (!ticket.data) return <Skeleton className="h-96" />;
  const t = ticket.data;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    reply.mutate(undefined);
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      <header className="flex items-start gap-3 border-b border-line p-5">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="grid size-9 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted lg:hidden"
            aria-label="Back to list"
          >
            <ArrowLeft className="size-4" />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-ink">{t.subject}</h2>
          <p className="text-sm text-ink-muted">
            <Link to={`/businesses/${t.tenantId}`} className="font-medium text-brand-ink">
              {t.tenantName}
            </Link>{' '}
            opened by {t.createdByName}
          </p>
        </div>
        <Badge tone={ticketTone[t.status]}>{ticketLabel[t.status]}</Badge>
      </header>
      <ol className="flex max-h-[28rem] flex-col gap-4 overflow-y-auto p-5">
        {t.messages.map((m) => (
          <li
            key={m.id}
            className={clsx('flex gap-3', m.author === 'platform' && 'flex-row-reverse')}
          >
            <Avatar name={m.authorName} size="sm" />
            <div
              className={clsx(
                'max-w-[80%] rounded-2xl px-4 py-3',
                m.author === 'platform' ? 'bg-blue text-white' : 'bg-surface-muted text-ink',
              )}
            >
              <p className="text-sm whitespace-pre-wrap">{m.body}</p>
              <p
                className={clsx(
                  'mt-1 text-xs',
                  m.author === 'platform' ? 'text-white/70' : 'text-ink-faint',
                )}
              >
                {m.authorName}, {formatDateTime(m.createdAt)}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="flex flex-col gap-3 border-t border-line p-5">
        {reply.error instanceof ApiRequestError ? <Notice>{reply.error.message}</Notice> : null}
        <Textarea
          aria-label="Reply"
          rows={3}
          placeholder="Write a reply"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex flex-wrap justify-end gap-2">
          {t.status === 'closed' ? (
            <Button
              type="button"
              variant="ghost"
              loading={setStatus.isPending}
              onClick={() => setStatus.mutate('open')}
            >
              Reopen
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                loading={setStatus.isPending}
                onClick={() => setStatus.mutate('closed')}
              >
                Close without reply
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!body.trim()}
                onClick={() => reply.mutate('closed')}
              >
                Reply and close
              </Button>
            </>
          )}
          <Button
            type="submit"
            icon={<Send className="size-4" />}
            disabled={!body.trim()}
            loading={reply.isPending}
          >
            Reply
          </Button>
        </div>
      </form>
    </Card>
  );
};
