import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MailCheck, Send } from 'lucide-react';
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
                <p className="text-xs font-medium text-ink-muted">Sender</p>
                <p className="mt-1 truncate text-sm font-semibold text-ink" title={s.from ?? ''}>
                  {s.from}
                </p>
              </div>
            </div>
            {s.lastError && s.failed7d > 0 ? (
              <Notice tone="warn">Last failure: {s.lastError}</Notice>
            ) : null}
          </>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 rounded-xl bg-surface-muted py-4 pr-4 pl-9 text-sm text-ink">
            <li>In Resend, add and verify the sending domain (for example quickslogix.com).</li>
            <li>
              Create an API key with sending access, and add it to{' '}
              <code className="font-mono text-xs">.secrets/production.txt</code> as{' '}
              <code className="font-mono text-xs">RESEND_API_KEY=re_...</code>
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
