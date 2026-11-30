import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError, type MyProfile } from '@platform/sdk';
import { Avatar, Button, Dialog, Field, Input, Notice, PhotoPicker } from '@platform/ui';
import { roleInfo } from '../team/team-logins';
import { useSignedIn } from '../../app/session';
import { mediaUrl } from '../../lib/config';

/** The signed-in person's own profile, shared by the rail, the phone header and the dialog. */
export const useMyProfile = () => {
  const { api } = useSignedIn();
  return useQuery({
    queryKey: ['me'],
    queryFn: async () => (await api.me()).user,
    staleTime: 5 * 60_000,
  });
};

/**
 * The signed-in person's avatar and name. Tapping it opens "Your profile": photo (camera on
 * phones), name and phone. A photo on someone who sees clients also shows on the booking site.
 */
export const MyProfileButton = ({ compact = false }: { compact?: boolean }) => {
  const { session } = useSignedIn();
  const me = useMyProfile();
  const [open, setOpen] = useState(false);
  const name = me.data?.name ?? session.user.name;
  const photo = me.data?.photo ? mediaUrl(me.data.photo) : null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Your profile"
        aria-label="Your profile"
        className={
          compact
            ? 'grid size-9 place-items-center rounded-xl'
            : 'flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition hover:opacity-85'
        }
      >
        <Avatar
          name={name}
          src={photo}
          size={compact ? 'xs' : 'sm'}
          className="ring-2 ring-current/20"
        />
        {compact ? null : (
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{name}</span>
            <span className="block text-xs opacity-70">{roleInfo[session.user.role].label}</span>
          </span>
        )}
      </button>
      <Dialog open={open} title="Your profile" onClose={() => setOpen(false)}>
        {me.data ? <ProfileForm me={me.data} onDone={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
};

const ProfileForm = ({ me, onDone }: { me: MyProfile; onDone: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: me.name, phone: me.phone ?? '' });
  const refresh = (next: MyProfile) => {
    queryClient.setQueryData(['me'], next);
    void queryClient.invalidateQueries({ queryKey: ['staff'] });
  };
  const save = useMutation({
    mutationFn: () =>
      api.updateMyProfile({ name: form.name.trim(), phone: form.phone.trim() || null }),
    onSuccess: (next) => {
      refresh(next);
      onDone();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <PhotoPicker
        name={me.name}
        src={me.photo ? mediaUrl(me.photo) : null}
        onPick={async (file) => refresh(await api.uploadMyPhoto(file))}
        onRemove={async () => refresh(await api.removeMyPhoto())}
      />
      {me.staffId ? (
        <p className="-mt-2 text-xs text-ink-muted">
          Clients see this photo when they choose who to book with.
        </p>
      ) : null}
      <Field label="Your name" error={error?.fieldError('name')}>
        {(p) => (
          <Input
            {...p}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
            minLength={2}
          />
        )}
      </Field>
      <Field
        label="Mobile number"
        hint="International format, e.g. +923001234567"
        error={error?.fieldError('phone')}
      >
        {(p) => (
          <Input
            {...p}
            type="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="+44 7700 900123"
          />
        )}
      </Field>
      <Field label="Email">{(p) => <Input {...p} value={me.email} disabled />}</Field>
      {error && !error.fieldError('name') && !error.fieldError('phone') ? (
        <Notice tone="bad">{error.message}</Notice>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save profile
        </Button>
      </div>
    </form>
  );
};
