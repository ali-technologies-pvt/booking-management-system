import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MailCheck, Send, ShieldCheck } from 'lucide-react';
import { ApiRequestError } from '@platform/sdk';
import { Badge, Button, Field, Input, Notice, Panel, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** Client email for the whole platform: is it set up, is it working, and a test send. */
export const EmailPanel = () => {
  const { api, session } = useSignedIn();
  const status = useQuery({ queryKey: ['platform', 'email'], queryFn: () => api.emailStatus() });
  const [to, setTo] = useState(session.admin.email);
  const test = useMutation({ mutationFn: (address: string) => api.sendTestEmail(address) });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    test.mutate(to);
  };

  if (!status.data) return <Skeleton className="h-72" />;
  const s = status.data;

  return (
    <Panel
      title="Client emails"
      subtitle="Confirmations, reminders and account emails, sent in each business’s name."
      action={
        s.configured ? <Badge tone="good">Sending</Badge> : <Badge tone="warn">Not set up</Badge>
      }
    >
      <div className="flex flex-col gap-5">
        {s.configured ? (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Tile label="Sent, 7 days" value={s.sent7d} />
              <Tile label="Failed, 7 days" value={s.failed7d} warn={s.failed7d > 0} />
              <div className="rounded-xl bg-surface-muted p-3">
                <p className="text-xs font-medium text-ink-muted">
                  Sender{s.provider ? ` via ${s.provider === 'brevo' ? 'Brevo' : 'Resend'}` : ''}
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-ink" title={s.from ?? ''}>
                  {s.from}
                </p>
              </div>
            </div>
            {s.lastError && s.failed7d > 0 ? (
              <Notice tone="warn">Last failure: {s.lastError}</Notice>
            ) : null}
            <BounceProtection on={s.bounceTracking} count={s.suppressedCount} />
          </>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 rounded-xl bg-surface-muted py-4 pr-4 pl-9 text-sm text-ink">
            <li>
              Create a free Brevo account, then under Senders, Domains, add quickslogix.com and
              authenticate it.
            </li>
            <li>
              Under SMTP &amp; API, create an API key and add it to{' '}
              <code className="font-mono text-xs">.secrets/production.txt</code> as{' '}
              <code className="font-mono text-xs">BREVO_API_KEY=xkeysib-...</code>
            </li>
            <li>Run the deploy again. Emails start straight away.</li>
          </ol>
        )}

        <form onSubmit={submit} className="flex flex-col gap-3">
          <Field
            label="Send a test email"
            hint="A sample booking confirmation, exactly as clients see it."
          >
            {(p) => (
              <div className="flex gap-2">
                <Input
                  {...p}
                  type="email"
                  required
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="flex-1"
                />
                <Button
                  type="submit"
                  loading={test.isPending}
                  disabled={!s.configured}
                  icon={<Send className="size-4" />}
                >
                  Send
                </Button>
              </div>
            )}
          </Field>
          {test.error instanceof ApiRequestError ? <Notice>{test.error.message}</Notice> : null}
          {test.data?.ok ? (
            <Notice tone="good">
              <span className="inline-flex items-center gap-2">
                <MailCheck className="size-4" /> Sent to {test.variables}. Check the inbox and spam
                folder.
              </span>
            </Notice>
          ) : null}
          {test.data && !test.data.ok ? (
            <Notice>Resend refused it: {test.data.error}</Notice>
          ) : null}
        </form>
      </div>
    </Panel>
  );
};

const Tile = ({ label, value, warn }: { label: string; value: number; warn?: boolean }) => (
  <div className="rounded-xl bg-surface-muted p-3">
    <p className="text-xs font-medium text-ink-muted">{label}</p>
    <p className={`num mt-1 font-display text-2xl font-bold ${warn ? 'text-bad' : 'text-ink'}`}>
      {value}
    </p>
  </div>
);

/** Bounce and spam-report protection: addresses that are never emailed again, with an undo. */
const BounceProtection = ({ on, count }: { on: boolean; count: number }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ['platform', 'email', 'suppressions'],
    queryFn: () => api.emailSuppressions(),
    enabled: open && count > 0,
  });
  const unblock = useMutation({
    mutationFn: (email: string) => api.unblockEmail(email),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['platform', 'email'] }),
  });

  return (
    <div className="rounded-xl bg-surface-muted p-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className={`mt-0.5 size-5 shrink-0 ${on ? 'text-good' : 'text-ink-faint'}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink">
            Bounce protection {on ? 'is on' : 'is off'}
          </p>
          <p className="mt-0.5 text-sm text-ink-muted">
            {on
              ? `Addresses that bounce or report spam are skipped, keeping emails out of spam folders. ${count} blocked so far.`
              : 'Use a Full access Resend key and run the deploy again to turn it on.'}
          </p>
        </div>
        {on && count > 0 ? (
          <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)}>
            {open ? 'Hide' : 'View'}
          </Button>
        ) : null}
      </div>
      {open && list.data ? (
        <ul className="mt-3 divide-y divide-line rounded-lg bg-surface">
          {list.data.map((row) => (
            <li key={row.email} className="flex items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{row.email}</p>
                <p className="truncate text-xs text-ink-muted">
                  {row.reason === 'complained' ? 'Reported spam' : row.detail}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                loading={unblock.isPending && unblock.variables === row.email}
                onClick={() => unblock.mutate(row.email)}
              >
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
