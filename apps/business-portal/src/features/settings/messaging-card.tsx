import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, MessageSquareText } from 'lucide-react';
import type { IntegrationKind, IntegrationStatus } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Badge, Button, Card, Field, Input, Notice, Skeleton } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** Saves a connection, then refreshes the status list and closes the form. */
const useConnect = (connect: () => Promise<unknown>, onSaved: () => void) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: connect,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['integrations'] });
      onSaved();
    },
  });
};

const WhatsappForm = ({ onSaved }: { onSaved: () => void }) => {
  const { api } = useSignedIn();
  const [form, setForm] = useState({
    phoneNumberId: '',
    businessAccountId: '',
    accessToken: '',
    templateLanguage: 'en',
  });
  const save = useConnect(() => api.connectWhatsapp(form), onSaved);
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <p className="text-sm text-ink-muted">
        From Meta Business Manager, WhatsApp, API setup. Approve three templates named
        appointment_confirmation, appointment_reminder and appointment_cancelled, each with five
        body values: client, service, staff, date and time, business name.
      </p>
      <Field label="Phone number ID" error={error?.fieldError('phoneNumberId')}>
        {(p) => (
          <Input
            {...p}
            required
            value={form.phoneNumberId}
            onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })}
          />
        )}
      </Field>
      <Field label="WhatsApp Business account ID" error={error?.fieldError('businessAccountId')}>
        {(p) => (
          <Input
            {...p}
            required
            value={form.businessAccountId}
            onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Permanent access token"
        hint="Stored encrypted. We never show it again."
        error={error?.fieldError('accessToken')}
      >
        {(p) => (
          <Input
            {...p}
            required
            type="password"
            autoComplete="off"
            value={form.accessToken}
            onChange={(e) => setForm({ ...form, accessToken: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Template language"
        hint="e.g. en, en_GB, en_US, ur"
        error={error?.fieldError('templateLanguage')}
      >
        {(p) => (
          <Input
            {...p}
            required
            value={form.templateLanguage}
            onChange={(e) => setForm({ ...form, templateLanguage: e.target.value })}
          />
        )}
      </Field>
      <div>
        <Button type="submit" loading={save.isPending}>
          Connect WhatsApp
        </Button>
      </div>
    </form>
  );
};

const SmsForm = ({ onSaved }: { onSaved: () => void }) => {
  const { api } = useSignedIn();
  const [form, setForm] = useState({ accountSid: '', authToken: '', from: '' });
  const save = useConnect(() => api.connectSms({ provider: 'twilio', ...form }), onSaved);
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <p className="text-sm text-ink-muted">
        From your Twilio console. Works for numbers in the USA, UK and Pakistan.
      </p>
      <Field label="Account SID" error={error?.fieldError('accountSid')}>
        {(p) => (
          <Input
            {...p}
            required
            placeholder="AC..."
            value={form.accountSid}
            onChange={(e) => setForm({ ...form, accountSid: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Auth token"
        hint="Stored encrypted. We never show it again."
        error={error?.fieldError('authToken')}
      >
        {(p) => (
          <Input
            {...p}
            required
            type="password"
            autoComplete="off"
            value={form.authToken}
            onChange={(e) => setForm({ ...form, authToken: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Sender"
        hint="Your Twilio number like +14155550100, or a sender name like GlowClinic"
        error={error?.fieldError('from')}
      >
        {(p) => (
          <Input
            {...p}
            required
            value={form.from}
            onChange={(e) => setForm({ ...form, from: e.target.value })}
          />
        )}
      </Field>
      <div>
        <Button type="submit" loading={save.isPending}>
          Connect SMS
        </Button>
      </div>
    </form>
  );
};

const channels: Record<
  Exclude<IntegrationKind, 'stripe'>,
  { title: string; body: string; icon: typeof MessageCircle }
> = {
  whatsapp: {
    title: 'WhatsApp',
    body: 'Confirmations and reminders from your own WhatsApp Business number.',
    icon: MessageCircle,
  },
  sms: {
    title: 'SMS',
    body: 'Used when a client is not on WhatsApp, or if WhatsApp fails.',
    icon: MessageSquareText,
  },
};

const statusTone = { active: 'good', pending: 'warn', failed: 'bad' } as const;

const ChannelRow = ({
  status,
}: {
  status: IntegrationStatus & { kind: Exclude<IntegrationKind, 'stripe'> };
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const disconnect = useMutation({
    mutationFn: () => api.disconnect(status.kind),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['integrations'] }),
  });
  const { title, body, icon: Icon } = channels[status.kind];

  return (
    <li className="py-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-ink">{title}</p>
            {status.connected && status.status ? (
              <Badge tone={statusTone[status.status]}>
                {status.status === 'failed' ? 'Needs attention' : 'Connected'}
              </Badge>
            ) : (
              <Badge>Not connected</Badge>
            )}
          </div>
          <p className="text-sm text-ink-muted">{status.summary ?? body}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {status.connected ? (
            <Button
              size="sm"
              variant="ghost"
              loading={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              Disconnect
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" onClick={() => setEditing(!editing)}>
            {editing ? 'Close' : status.connected ? 'Update' : 'Connect'}
          </Button>
        </div>
      </div>
      {editing ? (
        status.kind === 'whatsapp' ? (
          <WhatsappForm onSaved={() => setEditing(false)} />
        ) : (
          <SmsForm onSaved={() => setEditing(false)} />
        )
      ) : null}
    </li>
  );
};

/** Each business sends from its own WhatsApp and SMS accounts. Email is included for everyone. */
export const MessagingCard = () => {
  const { api } = useSignedIn();
  const integrations = useQuery({ queryKey: ['integrations'], queryFn: () => api.integrations() });

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-ink">Client messages</h2>
      <p className="text-sm text-ink-muted">
        Clients get a confirmation when they book and reminders 24 hours and 2 hours before. Email
        is always on.
      </p>
      {integrations.isPending ? (
        <Skeleton className="mt-4 h-32" />
      ) : (
        <ul className="divide-y divide-line/70">
          {(integrations.data ?? [])
            .filter(
              (s): s is IntegrationStatus & { kind: Exclude<IntegrationKind, 'stripe'> } =>
                s.kind !== 'stripe',
            )
            .map((status) => (
              <ChannelRow key={status.kind} status={status} />
            ))}
        </ul>
      )}
    </Card>
  );
};
