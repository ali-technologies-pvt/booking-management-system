import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserPlus } from 'lucide-react';
import type { PlatformSettings } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Avatar,
  Button,
  Dialog,
  Field,
  Input,
  Notice,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Textarea,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { OneTimePassword, Toggle } from '../../components/bits';
import { formatDate } from '../../lib/format';
import { EmailPanel } from './email-panel';

/** Platform-wide switches and the people who run the platform. */
export const SettingsPage = () => (
  <>
    <PageHeader title="Settings" subtitle="Rules for the whole platform and who can manage it." />
    <div className="grid gap-6 xl:grid-cols-2">
      <PlatformSettingsForm />
      <div className="flex flex-col gap-6">
        <EmailPanel />
        <AdminTeam />
      </div>
    </div>
  </>
);

const PlatformSettingsForm = () => {
  const { api } = useSignedIn();
  const settings = useQuery({ queryKey: ['platform', 'settings'], queryFn: () => api.settings() });
  if (!settings.data) return <Skeleton className="h-96" />;
  return <SettingsForm initial={settings.data} />;
};

const SettingsForm = ({ initial }: { initial: PlatformSettings }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: ['platform', 'plans'], queryFn: () => api.plans() });
  const [draft, setDraft] = useState<PlatformSettings>(initial);

  const save = useMutation({
    mutationFn: (input: PlatformSettings) => api.saveSettings(input),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'settings'], next);
      setDraft(next);
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(draft);
  };

  return (
    <Panel title="Sign-up and plans" subtitle="How new businesses join.">
      <form onSubmit={submit} className="flex flex-col gap-4">
        {save.error instanceof ApiRequestError ? <Notice>{save.error.message}</Notice> : null}
        {save.isSuccess ? <Notice tone="good">Saved.</Notice> : null}
        <Toggle
          label="Open sign-up"
          hint="Off means only you can create businesses, from the Businesses page."
          checked={draft.signupOpen}
          onChange={(signupOpen) => setDraft({ ...draft, signupOpen })}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="New businesses start on">
            {(p) => (
              <Select
                {...p}
                value={draft.defaultPlanId ?? ''}
                onChange={(e) => setDraft({ ...draft, defaultPlanId: e.target.value || null })}
              >
                <option value="">No plan (everything on)</option>
                {plans.data
                  ?.filter((plan) => plan.active)
                  .map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <Field label="Free trial, days" hint="0 starts the plan straight away.">
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                max={90}
                value={draft.trialDays}
                onChange={(e) => setDraft({ ...draft, trialDays: Number(e.target.value) })}
              />
            )}
          </Field>
        </div>
        <Field label="Support email" hint="Shown to businesses on their Help page.">
          {(p) => (
            <Input
              {...p}
              type="email"
              value={draft.supportEmail ?? ''}
              onChange={(e) => setDraft({ ...draft, supportEmail: e.target.value || null })}
            />
          )}
        </Field>
        <Field
          label="Announcement"
          hint="Shown at the top of every Business Portal until you clear it."
        >
          {(p) => (
            <Textarea
              {...p}
              rows={2}
              maxLength={200}
              placeholder="e.g. Scheduled maintenance on Sunday 2 to 3 AM"
              value={draft.announcement ?? ''}
              onChange={(e) => setDraft({ ...draft, announcement: e.target.value || null })}
            />
          )}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            Save settings
          </Button>
        </div>
      </form>
    </Panel>
  );
};

const AdminTeam = () => {
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();
  const admins = useQuery({ queryKey: ['platform', 'admins'], queryFn: () => api.admins() });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '' });
  const [password, setPassword] = useState<{ who: string; value: string } | null>(null);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['platform', 'admins'] });
  const add = useMutation({
    mutationFn: () => api.addAdmin(form),
    onSuccess: (result) => {
      setPassword({ who: form.name, value: result.temporaryPassword });
      setForm({ name: '', email: '' });
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.removeAdmin(id),
    onSuccess: refresh,
  });

  return (
    <Panel
      title="Platform team"
      subtitle="People who can sign in to Super Admin. Everyone has full control."
      action={
        <Button
          size="sm"
          variant="secondary"
          icon={<UserPlus className="size-4" />}
          onClick={() => {
            setPassword(null);
            add.reset();
            setAdding(true);
          }}
        >
          Add
        </Button>
      }
    >
      {remove.error instanceof ApiRequestError ? (
        <div className="mb-3">
          <Notice>{remove.error.message}</Notice>
        </div>
      ) : null}
      {!admins.data ? (
        <Skeleton className="h-32" />
      ) : (
        <ul className="divide-y divide-line">
          {admins.data.map((admin) => (
            <li key={admin.id} className="flex items-center gap-3 py-3">
              <Avatar name={admin.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">
                  {admin.name}
                  {admin.id === session.admin.id ? (
                    <span className="font-normal text-ink-faint"> (you)</span>
                  ) : null}
                </p>
                <p className="truncate text-sm text-ink-muted">
                  {admin.email}, since {formatDate(admin.createdAt)}
                </p>
              </div>
              {admin.id === session.admin.id ? null : (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${admin.name}`}
                  icon={<Trash2 className="size-4" />}
                  loading={remove.isPending && remove.variables === admin.id}
                  onClick={() => remove.mutate(admin.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} title="Add a platform admin" onClose={() => setAdding(false)}>
        {password ? (
          <div className="flex flex-col gap-4">
            <OneTimePassword password={password.value} who={password.who} />
            <div className="flex justify-end">
              <Button onClick={() => setAdding(false)}>Done</Button>
            </div>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate();
            }}
          >
            {add.error instanceof ApiRequestError ? <Notice>{add.error.message}</Notice> : null}
            <Field label="Name">
              {(p) => (
                <Input
                  {...p}
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              )}
            </Field>
            <Field label="Email">
              {(p) => (
                <Input
                  {...p}
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={add.isPending}>
                Add admin
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </Panel>
  );
};
