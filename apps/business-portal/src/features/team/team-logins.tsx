import { BranchAccess } from './branch-access';
import { useBranches } from '../../app/branches';
import { BranchTag } from '../../components/branch-switcher';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, KeyRound, MessageCircle, Plus, Trash2, UserCog } from 'lucide-react';
import type { Role, Staff, TeamLogin } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  Field,
  Input,
  Notice,
  Select,
  Skeleton,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

/** What each role means, in plain words, so the owner can choose without guessing. */
export const roleInfo: Record<Role, { label: string; sees: string }> = {
  owner: { label: 'Owner', sees: 'Everything, including payments, plan and settings.' },
  manager: {
    label: 'Manager',
    sees: 'All bookings, clients, services, team and reports. Not payments or plan.',
  },
  receptionist: {
    label: 'Reception',
    sees: 'All bookings and clients. Can book, move, check in and cancel.',
  },
  practitioner: {
    label: 'Doctor or therapist',
    sees: 'Only their own visits and calendar. Can check clients in and mark visits done.',
  },
};

const errorText = (error: unknown) =>
  error instanceof ApiRequestError ? error.message : error ? 'Something went wrong' : null;

/** The one-time password, with copy and a WhatsApp message to pass it on. */
const PasswordHandoff = ({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}) => {
  const business = useBusiness();
  const [copied, setCopied] = useState(false);
  const portal = window.location.origin;
  const message = `Hi ${name.split(' ')[0]}, your ${business.name} login is ready.\n\nOpen: ${portal}\nBusiness: ${business.slug}\nEmail: ${email}\nPassword: ${password}\n\nPlease change the password after you sign in.`;
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="good">
        Login created. Share these details with {name.split(' ')[0]}. The password is shown only
        once.
      </Notice>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl bg-surface-muted p-4 text-sm">
        <dt className="text-ink-muted">Business</dt>
        <dd className="font-semibold text-ink">{business.slug}</dd>
        <dt className="text-ink-muted">Email</dt>
        <dd className="truncate font-semibold text-ink">{email}</dd>
        <dt className="text-ink-muted">Password</dt>
        <dd className="num font-mono text-base font-bold text-ink">{password}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          onClick={() => {
            void navigator.clipboard?.writeText(message);
            setCopied(true);
          }}
        >
          {copied ? 'Copied' : 'Copy details'}
        </Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
        >
          <Button variant="secondary" icon={<MessageCircle className="size-4" />}>
            Send on WhatsApp
          </Button>
        </a>
      </div>
    </div>
  );
};

/** Add a login: who, what role, and for practitioners which calendar is theirs. */
export const AddLoginForm = ({
  staff,
  logins,
  forStaff,
  onDone,
}: {
  staff: Staff[];
  logins: TeamLogin[];
  /** Opened from a team member's card: their column is chosen already. */
  forStaff?: Staff;
  onDone: () => void;
}) => {
  const { api, session } = useSignedIn();
  const queryClient = useQueryClient();
  const free = staff.filter((s) => !logins.some((l) => l.staffId === s.id));
  const [form, setForm] = useState({
    name: forStaff?.displayName ?? '',
    email: '',
    role: (forStaff ? 'practitioner' : 'receptionist') as Role,
    staffId: forStaff?.id ?? '',
    // A practitioner's login starts at their own branch; someone limited hands out their own.
    branchIds: (forStaff ? [forStaff.branchId] : (session.user.branchIds ?? null)) as
      string[] | null,
  });
  const add = useMutation({
    mutationFn: () =>
      api.addTeamLogin({
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        staffId: form.staffId || null,
        branchIds: form.role === 'owner' ? null : form.branchIds,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['team-logins'] }),
  });
  const roles: Role[] =
    session.user.role === 'owner'
      ? ['practitioner', 'receptionist', 'manager', 'owner']
      : ['practitioner', 'receptionist'];

  if (add.data) {
    return add.data.temporaryPassword ? (
      <div className="flex flex-col gap-4">
        <PasswordHandoff
          name={add.data.login.name}
          email={add.data.login.email}
          password={add.data.temporaryPassword}
        />
        <Button onClick={onDone}>Done</Button>
      </div>
    ) : (
      <div className="flex flex-col gap-4">
        <Notice tone="good">
          {add.data.login.name} already has a password from another business. They can sign in here
          with it now.
        </Notice>
        <Button onClick={onDone}>Done</Button>
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {errorText(add.error) ? <Notice>{errorText(add.error)}</Notice> : null}
      <Field label="Full name">
        {(p) => (
          <Input
            {...p}
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Email" hint="They sign in with this email.">
        {(p) => (
          <Input
            {...p}
            required
            type="email"
            autoComplete="off"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        )}
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">What can they see?</legend>
        {roles.map((role) => (
          <label
            key={role}
            className={`flex cursor-pointer items-start gap-3 rounded-2xl p-3.5 ring-1 transition ${
              form.role === role ? 'bg-brand-soft ring-brand' : 'bg-surface ring-line'
            }`}
          >
            <input
              type="radio"
              name="role"
              className="mt-1 size-4 accent-[var(--brand)]"
              checked={form.role === role}
              onChange={() => setForm({ ...form, role })}
            />
            <span>
              <span className="block font-semibold text-ink">{roleInfo[role].label}</span>
              <span className="block text-sm text-ink-muted">{roleInfo[role].sees}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {forStaff ? null : (
        <Field
          label="Their calendar"
          hint={
            form.role === 'practitioner'
              ? 'Required. They will see only this calendar.'
              : 'Optional. Pick one if they also see clients themselves.'
          }
        >
          {(p) => (
            <Select
              {...p}
              required={form.role === 'practitioner'}
              value={form.staffId}
              onChange={(e) => setForm({ ...form, staffId: e.target.value })}
            >
              <option value="">{form.role === 'practitioner' ? 'Choose…' : 'None'}</option>
              {free.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {form.role === 'owner' ? null : (
        <BranchAccess
          value={form.branchIds}
          onChange={(branchIds) => setForm({ ...form, branchIds })}
        />
      )}
      <Button type="submit" size="lg" loading={add.isPending}>
        Create login
      </Button>
    </form>
  );
};

/** Everyone who can sign in, with their role and the calendar they work in. */
export const TeamLogins = ({ staff }: { staff: Staff[] }) => {
  const { api, session } = useSignedIn();
  const { multi, nameOf } = useBranches();
  const queryClient = useQueryClient();
  const logins = useQuery({ queryKey: ['team-logins'], queryFn: api.teamLogins });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<TeamLogin | null>(null);
  const [reset, setReset] = useState<{ login: TeamLogin; password: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['team-logins'] });

  const resetPassword = useMutation({
    mutationFn: (login: TeamLogin) => api.resetTeamPassword(login.userId),
    onSuccess: (result, login) => setReset({ login, password: result.temporaryPassword }),
  });
  const list = logins.data ?? [];
  const staffName = (id: string | null) => staff.find((s) => s.id === id)?.displayName ?? null;

  return (
    <section className="mt-10">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Logins and access</h2>
          <p className="text-sm text-ink-muted">
            Each person signs in with their own email. Doctors and therapists see only their own
            visits.
          </p>
        </div>
        <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
          Add a login
        </Button>
      </div>

      <Card className="overflow-hidden">
        {logins.isPending ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((login) => {
              const column = staffName(login.staffId);
              const isMe = login.userId === session.user.id;
              return (
                <li key={login.userId} className="flex flex-wrap items-center gap-3 px-5 py-4">
                  <Avatar name={login.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">
                      {login.name}
                      {isMe ? <span className="font-normal text-ink-faint"> (you)</span> : null}
                    </p>
                    <p className="truncate text-sm text-ink-muted">
                      {login.email}
                      {column ? `, calendar: ${column}` : ''}
                    </p>
                    {multi && login.branchIds ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {login.branchIds.map((id) => (
                          <BranchTag key={id} name={nameOf(id)} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <Badge tone={login.role === 'practitioner' ? 'brand' : 'neutral'}>
                    {roleInfo[login.role].label}
                  </Badge>
                  <span className="hidden w-28 text-right text-xs text-ink-faint md:block">
                    {login.lastLoginAt
                      ? `Last in ${new Date(login.lastLoginAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
                      : 'Not signed in yet'}
                  </span>
                  {isMe ? (
                    <span className="w-[4.5rem]" />
                  ) : (
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Change access for ${login.name}`}
                        icon={<UserCog className="size-4" />}
                        onClick={() => setEditing(login)}
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`New password for ${login.name}`}
                        loading={resetPassword.isPending && resetPassword.variables === login}
                        icon={<KeyRound className="size-4" />}
                        onClick={() => resetPassword.mutate(login)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {errorText(resetPassword.error) ? (
        <div className="mt-3">
          <Notice>{errorText(resetPassword.error)}</Notice>
        </div>
      ) : null}

      <Dialog open={adding} title="Add a login" onClose={() => setAdding(false)}>
        {adding ? (
          <AddLoginForm staff={staff} logins={list} onDone={() => setAdding(false)} />
        ) : null}
      </Dialog>
      <Dialog open={editing !== null} title="Change access" onClose={() => setEditing(null)}>
        {editing ? (
          <EditLogin
            key={editing.userId}
            login={editing}
            staff={staff}
            logins={list}
            onDone={() => {
              setEditing(null);
              void refresh();
            }}
          />
        ) : null}
      </Dialog>
      <Dialog open={reset !== null} title="New password" onClose={() => setReset(null)}>
        {reset ? (
          <div className="flex flex-col gap-4">
            <PasswordHandoff
              name={reset.login.name}
              email={reset.login.email}
              password={reset.password}
            />
            <Button onClick={() => setReset(null)}>Done</Button>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
};

const EditLogin = ({
  login,
  staff,
  logins,
  onDone,
}: {
  login: TeamLogin;
  staff: Staff[];
  logins: TeamLogin[];
  onDone: () => void;
}) => {
  const { api, session } = useSignedIn();
  const [role, setRole] = useState<Role>(login.role);
  const [staffId, setStaffId] = useState(login.staffId ?? '');
  const [branchIds, setBranchIds] = useState<string[] | null>(login.branchIds ?? null);
  const save = useMutation({
    mutationFn: () =>
      api.updateTeamLogin(login.userId, {
        role,
        staffId: staffId || null,
        branchIds: role === 'owner' ? null : branchIds,
      }),
    onSuccess: onDone,
  });
  const remove = useMutation({
    mutationFn: () => api.removeTeamLogin(login.userId),
    onSuccess: onDone,
  });
  const [confirming, setConfirming] = useState(false);
  const roles: Role[] =
    session.user.role === 'owner'
      ? ['practitioner', 'receptionist', 'manager', 'owner']
      : ['practitioner', 'receptionist'];
  const free = staff.filter(
    (s) => s.id === login.staffId || !logins.some((l) => l.staffId === s.id),
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        {login.name}, {login.email}
      </p>
      {errorText(save.error ?? remove.error) ? (
        <Notice>{errorText(save.error ?? remove.error)}</Notice>
      ) : null}
      <Field label="Role" hint={roleInfo[role].sees}>
        {(p) => (
          <Select {...p} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(roles.includes(login.role) ? roles : [login.role, ...roles]).map((r) => (
              <option key={r} value={r}>
                {roleInfo[r].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Their calendar">
        {(p) => (
          <Select {...p} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">{role === 'practitioner' ? 'Choose…' : 'None'}</option>
            {free.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {role === 'owner' ? null : <BranchAccess value={branchIds} onChange={setBranchIds} />}
      <Button size="lg" loading={save.isPending} onClick={() => save.mutate()}>
        Save
      </Button>
      {confirming ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-bad-soft p-4">
          <p className="text-sm text-ink">
            {login.name} will no longer be able to sign in. Their calendar and bookings stay.
          </p>
          <div className="flex gap-2">
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              Remove login
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="ghost"
          icon={<Trash2 className="size-4" />}
          onClick={() => setConfirming(true)}
        >
          Remove login
        </Button>
      )}
    </div>
  );
};
