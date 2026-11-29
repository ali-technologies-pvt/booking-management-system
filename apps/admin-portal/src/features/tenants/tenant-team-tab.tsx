import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { roleSchema, type Role } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Avatar,
  Button,
  Dialog,
  Field,
  Input,
  Notice,
  Panel,
  Select,
  Skeleton,
} from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { OneTimePassword } from '../../components/bits';
import { formatDate, formatDateTime } from '../../lib/format';

export const roleLabels: Record<Role, string> = {
  owner: 'Owner',
  manager: 'Manager',
  receptionist: 'Reception',
  practitioner: 'Practitioner',
};

/** Everyone who can sign in to this business, with their role. */
export const TenantTeamTab = ({ tenantId }: { tenantId: string }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const key = ['platform', 'tenant-users', tenantId];
  const users = useQuery({ queryKey: key, queryFn: () => api.tenantUsers(tenantId) });
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ name: string; email: string; role: Role }>({
    name: '',
    email: '',
    role: 'receptionist',
  });
  const [password, setPassword] = useState<{ who: string; value: string } | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: ['platform', 'tenant', tenantId] });
  };
  const add = useMutation({
    mutationFn: () => api.addTenantUser(tenantId, form),
    onSuccess: (result) => {
      if (result.temporaryPassword) {
        setPassword({ who: form.name, value: result.temporaryPassword });
      } else {
        setAdding(false);
      }
      setForm({ name: '', email: '', role: 'receptionist' });
      refresh();
    },
  });
  const changeRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      api.changeRole(tenantId, userId, role),
    onSuccess: (next) => queryClient.setQueryData(key, next),
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeTenantUser(tenantId, userId),
    onSuccess: refresh,
  });
  const reset = useMutation({
    mutationFn: ({ userId }: { userId: string; name: string }) =>
      api.resetPassword(tenantId, userId),
    onSuccess: (result, { name }) => {
      setPassword({ who: name, value: result.temporaryPassword });
      setAdding(true);
    },
  });
  const error = changeRole.error ?? remove.error ?? reset.error;

  return (
    <Panel
      title="People who can sign in"
      subtitle="Change roles, reset a forgotten password, or add someone for the owner."
      action={
        <Button
          size="sm"
          icon={<UserPlus className="size-4" />}
          onClick={() => {
            setPassword(null);
            add.reset();
            setAdding(true);
          }}
        >
          Add person
        </Button>
      }
    >
      {error instanceof ApiRequestError ? (
        <div className="mb-3">
          <Notice>{error.message}</Notice>
        </div>
      ) : null}
      {!users.data ? (
        <Skeleton className="h-40" />
      ) : (
        <ul className="divide-y divide-line">
          {users.data.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center gap-3 py-3">
              <Avatar name={user.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{user.name}</p>
                <p className="truncate text-sm text-ink-muted">
                  {user.email}, last signed in{' '}
                  {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'never'}
                </p>
                <p className="text-xs text-ink-faint">Joined {formatDate(user.joinedAt)}</p>
              </div>
              <div className="w-40 shrink-0">
                <Select
                  aria-label={`Role for ${user.name}`}
                  value={user.role}
                  onChange={(e) =>
                    changeRole.mutate({ userId: user.id, role: e.target.value as Role })
                  }
                >
                  {roleSchema.options.map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Reset password for ${user.name}`}
                title="Reset password"
                icon={<KeyRound className="size-4" />}
                loading={reset.isPending && reset.variables?.userId === user.id}
                onClick={() => reset.mutate({ userId: user.id, name: user.name })}
              />
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove ${user.name}`}
                title="Remove from this business"
                icon={<Trash2 className="size-4" />}
                loading={remove.isPending && remove.variables === user.id}
                onClick={() => remove.mutate(user.id)}
              />
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={adding}
        title={password ? 'Password ready' : 'Add a person'}
        onClose={() => setAdding(false)}
      >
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
            <Field
              label="Email"
              hint="If they already have an account, they join with their own password."
            >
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
            <Field label="Role">
              {(p) => (
                <Select
                  {...p}
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                >
                  {roleSchema.options.map((r) => (
                    <option key={r} value={r}>
                      {roleLabels[r]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={add.isPending}>
                Add person
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </Panel>
  );
};
