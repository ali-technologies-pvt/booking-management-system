import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, MessageSquareText, Send } from 'lucide-react';
import type { NotificationOverview, NotificationSetupStatus } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Field,
  Input,
  Notice,
  Panel,
  Segmented,
  Select,
  Skeleton,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { formatDateTime } from '../../lib/format';

const statusLabel: Record<NotificationSetupStatus, string> = {
  requested: 'Requested',
  in_progress: 'In progress',
  live: 'Live',
};

const languageLabel = { en: 'English', ur: 'Urdu', roman_ur: 'Roman Urdu' } as const;

const errorOf = (error: unknown) => (error instanceof ApiRequestError ? error : null);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <>
    <dt className="text-ink-muted">{label}</dt>
    <dd className="font-medium text-ink">{children}</dd>
  </>
);

/** Status, what the business asked for, the credentials we enter for them, and a test send. */
export const TenantMessagingTab = ({ tenantId }: { tenantId: string }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const key = ['platform', 'messaging', tenantId];
  const overview = useQuery({ queryKey: key, queryFn: () => api.messaging(tenantId) });
  const update = (data: NotificationOverview) => {
    queryClient.setQueryData(key, data);
    void queryClient.invalidateQueries({ queryKey: ['platform', 'messaging-queue'] });
  };

  if (!overview.data) return <Skeleton className="h-96" />;
  const data = overview.data;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <WhatsappPanel tenantId={tenantId} overview={data} onSaved={update} />
        <SmsPanel tenantId={tenantId} overview={data} onSaved={update} />
      </div>
      <div className="flex flex-col gap-6">
        <StatusPanel
          key={data.setup?.updatedAt ?? 'none'}
          tenantId={tenantId}
          overview={data}
          onSaved={update}
        />
        <RequestPanel overview={data} />
        <TestPanel tenantId={tenantId} overview={data} />
      </div>
    </div>
  );
};

const StatusPanel = ({
  tenantId,
  overview,
  onSaved,
}: {
  tenantId: string;
  overview: NotificationOverview;
  onSaved: (data: NotificationOverview) => void;
}) => {
  const { api } = useSignedIn();
  const [status, setStatus] = useState<NotificationSetupStatus>(
    overview.setup?.status ?? 'requested',
  );
  const [note, setNote] = useState(overview.setup?.adminNote ?? '');
  const save = useMutation({
    mutationFn: () => api.setMessagingStatus(tenantId, status, note.trim() || null),
    onSuccess: onSaved,
  });
  const goingLive = status === 'live' && !overview.whatsapp.connected && !overview.sms.connected;
  return (
    <Panel title="Setup status" subtitle="The business sees this and your note in Settings.">
      <div className="flex flex-col gap-4">
        <Segmented
          label="Status"
          value={status}
          onChange={setStatus}
          options={(['requested', 'in_progress', 'live'] as const).map((value) => ({
            value,
            label: statusLabel[value],
          }))}
        />
        <Field
          label="Note for the business"
          hint="For example: Waiting for Meta to approve your name."
        >
          {(p) => (
            <Input {...p} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        {goingLive ? (
          <Notice tone="warn">
            Save WhatsApp or SMS details and send a test before going live.
          </Notice>
        ) : null}
        {errorOf(save.error) ? <Notice>{errorOf(save.error)?.message}</Notice> : null}
        <Button loading={save.isPending} disabled={goingLive} onClick={() => save.mutate()}>
          Save status
        </Button>
      </div>
    </Panel>
  );
};

const RequestPanel = ({ overview }: { overview: NotificationOverview }) => {
  const setup = overview.setup;
  return (
    <Panel
      title="What they asked for"
      subtitle={setup ? `Sent ${formatDateTime(setup.requestedAt)}` : 'No request yet'}
    >
      {setup ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <Row label="Contact">
            {setup.details.contactName},{' '}
            <a className="text-brand-ink" href={`tel:${setup.details.contactPhone}`}>
              {setup.details.contactPhone}
            </a>
          </Row>
          <Row label="WhatsApp number">{setup.details.whatsappNumber ?? 'Wants a suggestion'}</Row>
          <Row label="On WhatsApp app">
            {setup.details.numberOnWhatsappApp ? 'Yes, must move' : 'No'}
          </Row>
          <Row label="Meta Business">{setup.details.hasMetaBusiness ? 'Has one' : 'Needs one'}</Row>
          <Row label="Display name">{setup.details.displayName}</Row>
          <Row label="Languages">
            {setup.details.languages.map((l) => languageLabel[l]).join(', ')}
          </Row>
          <Row label="SMS">
            {setup.details.wantsSms ? (setup.details.smsSender ?? 'Yes, no sender name') : 'No'}
          </Row>
          {setup.details.notes ? <Row label="Notes">{setup.details.notes}</Row> : null}
        </dl>
      ) : (
        <p className="text-sm text-ink-muted">
          You can still set it up, for example after a phone call. Saving details starts the record.
        </p>
      )}
    </Panel>
  );
};

const connectedBadge = (connected: boolean, failed: boolean) =>
  failed ? (
    <Badge tone="bad">Failed last send</Badge>
  ) : connected ? (
    <Badge tone="good">Saved</Badge>
  ) : (
    <Badge>Not set</Badge>
  );

const WhatsappPanel = ({
  tenantId,
  overview,
  onSaved,
}: {
  tenantId: string;
  overview: NotificationOverview;
  onSaved: (data: NotificationOverview) => void;
}) => {
  const { api } = useSignedIn();
  const languages = overview.setup?.details.languages ?? ['en'];
  const [form, setForm] = useState({
    phoneNumberId: '',
    businessAccountId: '',
    accessToken: '',
    templateLanguage: languages.includes('ur') ? 'ur' : 'en',
  });
  const save = useMutation({
    mutationFn: () => api.saveWhatsapp(tenantId, form),
    onSuccess: (data) => {
      onSaved(data);
      setForm({ ...form, accessToken: '' });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.removeMessaging(tenantId, 'whatsapp'),
    onSuccess: onSaved,
  });
  const error = errorOf(save.error);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Panel
      title="WhatsApp (Meta Cloud API)"
      subtitle={overview.whatsapp.summary ?? 'From the business’s own number.'}
      action={
        <span className="flex items-center gap-2">
          <MessageCircle className="size-4 text-brand" />
          {connectedBadge(overview.whatsapp.connected, overview.whatsapp.status === 'failed')}
        </span>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="rounded-xl bg-surface-muted p-3 text-sm text-ink-muted">
          In Meta Business Suite open WhatsApp Manager, then Phone numbers. Copy the{' '}
          <strong className="text-ink">Phone number ID</strong> and{' '}
          <strong className="text-ink">WhatsApp Business Account ID</strong> (both long numbers, not
          the phone number). Create a System User with WhatsApp permissions and generate a{' '}
          <strong className="text-ink">permanent token</strong> (starts with EAA). Approve the
          templates appointment_confirmation, appointment_reminder and appointment_cancelled.
        </p>
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Phone number ID"
            hint="About 15 digits, e.g. 109876543210987"
            error={error?.fieldError('phoneNumberId')}
          >
            {(p) => (
              <Input
                {...p}
                required
                inputMode="numeric"
                value={form.phoneNumberId}
                onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })}
              />
            )}
          </Field>
          <Field
            label="WhatsApp Business Account ID"
            hint="Also a long number"
            error={error?.fieldError('businessAccountId')}
          >
            {(p) => (
              <Input
                {...p}
                required
                inputMode="numeric"
                value={form.businessAccountId}
                onChange={(e) => setForm({ ...form, businessAccountId: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field
          label="Permanent access token"
          hint="Stored encrypted. Never shown again."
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
        <Field label="Template language" hint="Language code the templates were approved in.">
          {(p) => (
            <Select
              {...p}
              value={form.templateLanguage}
              onChange={(e) => setForm({ ...form, templateLanguage: e.target.value })}
            >
              <option value="en">English (en)</option>
              <option value="en_GB">English UK (en_GB)</option>
              <option value="en_US">English US (en_US)</option>
              <option value="ur">Urdu (ur)</option>
            </Select>
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending}>
            {overview.whatsapp.connected ? 'Replace details' : 'Save WhatsApp'}
          </Button>
          {overview.whatsapp.connected ? (
            <Button
              type="button"
              variant="ghost"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </form>
    </Panel>
  );
};

const SmsPanel = ({
  tenantId,
  overview,
  onSaved,
}: {
  tenantId: string;
  overview: NotificationOverview;
  onSaved: (data: NotificationOverview) => void;
}) => {
  const { api } = useSignedIn();
  const [form, setForm] = useState({
    provider: 'twilio' as const,
    accountSid: '',
    authToken: '',
    from: overview.setup?.details.smsSender ?? '',
  });
  const save = useMutation({
    mutationFn: () => api.saveSms(tenantId, form),
    onSuccess: (data) => {
      onSaved(data);
      setForm({ ...form, authToken: '' });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.removeMessaging(tenantId, 'sms'),
    onSuccess: onSaved,
  });
  const error = errorOf(save.error);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <Panel
      title="SMS (Twilio)"
      subtitle={overview.sms.summary ?? 'For clients not on WhatsApp.'}
      action={
        <span className="flex items-center gap-2">
          <MessageSquareText className="size-4 text-brand" />
          {connectedBadge(overview.sms.connected, overview.sms.status === 'failed')}
        </span>
      }
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Account SID"
            hint="Starts with AC, from the Twilio console"
            error={error?.fieldError('accountSid')}
          >
            {(p) => (
              <Input
                {...p}
                required
                value={form.accountSid}
                onChange={(e) => setForm({ ...form, accountSid: e.target.value })}
              />
            )}
          </Field>
          <Field label="Auth token" hint="Stored encrypted" error={error?.fieldError('authToken')}>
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
        </div>
        <Field
          label="Sender"
          hint="A number in +country format, or a name of 3 to 11 letters (UK, Pakistan)"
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
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending}>
            {overview.sms.connected ? 'Replace details' : 'Save SMS'}
          </Button>
          {overview.sms.connected ? (
            <Button
              type="button"
              variant="ghost"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </form>
    </Panel>
  );
};

const TestPanel = ({
  tenantId,
  overview,
}: {
  tenantId: string;
  overview: NotificationOverview;
}) => {
  const { api } = useSignedIn();
  const [channel, setChannel] = useState<'whatsapp' | 'sms'>(
    overview.whatsapp.connected || !overview.sms.connected ? 'whatsapp' : 'sms',
  );
  const [to, setTo] = useState(overview.setup?.details.contactPhone ?? '');
  const test = useMutation({
    mutationFn: () => api.testMessaging(tenantId, { channel, to: to.trim() }),
  });
  const error = errorOf(test.error);
  return (
    <Panel title="Send a test" subtitle="A real message, so you know it works before going live.">
      <div className="flex flex-col gap-4">
        <Segmented
          label="Channel"
          value={channel}
          onChange={(value) => {
            setChannel(value);
            test.reset();
          }}
          options={[
            { value: 'whatsapp', label: 'WhatsApp' },
            { value: 'sms', label: 'SMS' },
          ]}
        />
        <Field
          label="Send to"
          hint="In +country format. WhatsApp sends Meta’s hello_world message."
          error={error?.fieldError('to')}
        >
          {(p) => <Input {...p} type="tel" value={to} onChange={(e) => setTo(e.target.value)} />}
        </Field>
        {test.data ? (
          <Notice tone={test.data.ok ? 'good' : 'bad'}>{test.data.message}</Notice>
        ) : null}
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <Button
          variant="secondary"
          icon={<Send className="size-4" />}
          loading={test.isPending}
          onClick={() => test.mutate()}
        >
          Send test
        </Button>
      </div>
    </Panel>
  );
};
