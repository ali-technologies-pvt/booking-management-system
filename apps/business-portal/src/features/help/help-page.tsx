import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import clsx from 'clsx';
import { ArrowLeft, LifeBuoy, Plus, Send } from 'lucide-react';
import type { TicketStatus } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Notice,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';

const statusTone = { open: 'brand', waiting: 'good', closed: 'neutral' } as const;
const statusText: Record<TicketStatus, string> = {
  open: 'With our team',
  waiting: 'Replied',
  closed: 'Closed',
};
const when = (iso: string) =>
  new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));

/** Ask the platform team for help and follow the replies. */
export const HelpPage = () => {
  const { api } = useSignedIn();
  const [params, setParams] = useSearchParams();
  const selected = params.get('ticket');
  const composing = params.has('topic') || params.has('new');
  const tickets = useQuery({ queryKey: ['support', 'tickets'], queryFn: () => api.tickets() });
  const plan = useQuery({ queryKey: ['account', 'plan'], queryFn: () => api.myPlan() });

  return (
    <>
      <PageHeader
        title="Help"
        subtitle={
          plan.data?.supportEmail
            ? `Ask us anything here, or email ${plan.data.supportEmail}.`
            : 'Ask us anything. We reply here and you get it on this page.'
        }
        actions={
          <Button icon={<Plus className="size-4" />} onClick={() => setParams({ new: '1' })}>
            New question
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className={clsx('overflow-hidden', (selected || composing) && 'hidden lg:block')}>
          {!tickets.data ? (
            <Skeleton className="m-4 h-40" />
          ) : tickets.data.length === 0 ? (
            <EmptyState
              icon={<LifeBuoy className="size-5" />}
              title="No questions yet"
              body="Stuck on something? Ask and the platform team will get back to you."
            />
          ) : (
            <ul className="divide-y divide-line">
              {tickets.data.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setParams({ ticket: t.id })}
                    className={clsx(
                      'flex w-full flex-col gap-1 px-4 py-3.5 text-left hover:bg-surface-muted',
                      selected === t.id && 'bg-surface-muted',
                    )}
                  >
                    <span className="truncate font-semibold text-ink">{t.subject}</span>
                    <span className="truncate text-sm text-ink-muted">{t.lastMessage}</span>
                    <span className="flex items-center gap-2 text-xs text-ink-faint">
                      <Badge tone={statusTone[t.status]}>{statusText[t.status]}</Badge>
                      {when(t.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className={clsx(!selected && !composing && 'hidden lg:block')}>
          {composing ? (
            <NewQuestion
              topic={params.get('topic')}
              onDone={(id) => setParams(id ? { ticket: id } : {})}
            />
          ) : selected ? (
            <Thread id={selected} onBack={() => setParams({})} />
          ) : (
            <Card className="grid min-h-72 place-items-center p-8 text-center text-ink-faint">
              Pick a conversation, or ask a new question.
            </Card>
          )}
        </div>
      </div>
    </>
  );
};

const NewQuestion = ({
  topic,
  onDone,
}: {
  topic: string | null;
  onDone: (id: string | null) => void;
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [subject, setSubject] = useState(topic === 'plan' ? 'I would like to change my plan' : '');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const open = useMutation({
    mutationFn: () => api.openTicket({ subject, body, priority }),
    onSuccess: (ticket) => {
      void queryClient.invalidateQueries({ queryKey: ['support', 'tickets'] });
      onDone(ticket.id);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    open.mutate();
  };
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold text-ink">New question</h2>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {open.error instanceof ApiRequestError ? <Notice>{open.error.message}</Notice> : null}
        <Field label="Subject">
          {(p) => (
            <Input
              {...p}
              required
              minLength={3}
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          )}
        </Field>
        <Field label="What do you need?">
          {(p) => (
            <Textarea
              {...p}
              required
              minLength={3}
              rows={5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          )}
        </Field>
        <Field label="How urgent is it?">
          {(p) => (
            <Select
              {...p}
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
            >
              <option value="low">Whenever you can</option>
              <option value="normal">Normal</option>
              <option value="high">Urgent, it stops us working</option>
            </Select>
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onDone(null)}>
            Cancel
          </Button>
          <Button type="submit" icon={<Send className="size-4" />} loading={open.isPending}>
            Send
          </Button>
        </div>
      </form>
    </Card>
  );
};

const Thread = ({ id, onBack }: { id: string; onBack: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const ticket = useQuery({ queryKey: ['support', 'ticket', id], queryFn: () => api.ticket(id) });
  const reply = useMutation({
    mutationFn: () => api.replyToTicket(id, body),
    onSuccess: (next) => {
      queryClient.setQueryData(['support', 'ticket', id], next);
      void queryClient.invalidateQueries({ queryKey: ['support', 'tickets'] });
      setBody('');
    },
  });
  if (!ticket.data) return <Skeleton className="h-80" />;
  const t = ticket.data;
  return (
    <Card className="flex flex-col overflow-hidden">
      <header className="flex items-start gap-3 border-b border-line p-5">
        <button
          type="button"
          onClick={onBack}
          className="grid size-9 place-items-center rounded-xl text-ink-muted hover:bg-surface-muted lg:hidden"
          aria-label="Back to list"
        >
          <ArrowLeft className="size-4" />
        </button>
        <h2 className="min-w-0 flex-1 text-lg font-semibold text-ink">{t.subject}</h2>
        <Badge tone={statusTone[t.status]}>{statusText[t.status]}</Badge>
      </header>
      <ol className="flex max-h-[28rem] flex-col gap-4 overflow-y-auto p-5">
        {t.messages.map((m) => (
          <li key={m.id} className={clsx('flex', m.author === 'business' && 'justify-end')}>
            <div
              className={clsx(
                'max-w-[85%] rounded-2xl px-4 py-3',
                m.author === 'business' ? 'bg-brand text-on-brand' : 'bg-navy text-white',
              )}
            >
              <p className="text-sm whitespace-pre-wrap">{m.body}</p>
              <p className="mt-1 text-xs text-white/70">
                {m.author === 'platform' ? `${m.authorName}, support team` : m.authorName},{' '}
                {when(m.createdAt)}
              </p>
            </div>
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          reply.mutate();
        }}
        className="flex flex-col gap-3 border-t border-line p-5"
      >
        {reply.error instanceof ApiRequestError ? <Notice>{reply.error.message}</Notice> : null}
        <Textarea
          aria-label="Reply"
          rows={3}
          placeholder={t.status === 'closed' ? 'Write to open it again' : 'Write a reply'}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex justify-end">
          <Button
            type="submit"
            icon={<Send className="size-4" />}
            disabled={!body.trim()}
            loading={reply.isPending}
          >
            Send
          </Button>
        </div>
      </form>
    </Card>
  );
};
