import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Staff } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Field, Input, Notice, Textarea } from '@platform/ui';
import { useSignedIn } from '../../app/session';

export const StaffForm = ({ staff, onDone }: { staff?: Staff; onDone: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    displayName: staff?.displayName ?? '',
    title: staff?.title ?? '',
    bio: staff?.bio ?? '',
    active: staff?.active ?? true,
  });
  const save = useMutation({
    mutationFn: () => {
      const draft = {
        displayName: form.displayName,
        title: form.title.trim() || null,
        bio: form.bio.trim() || null,
        active: form.active,
      };
      return staff ? api.updateStaff(staff.id, draft) : api.createStaff(draft);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['staff'] });
      onDone();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <Field label="Name" error={error?.fieldError('displayName')}>
        {(p) => (
          <Input
            {...p}
            required
            placeholder="e.g. Dr. Sara Khan"
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        )}
      </Field>
      <Field label="Title" hint="Shown to clients, e.g. Senior aesthetician">
        {(p) => (
          <Input
            {...p}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        )}
      </Field>
      <Field label="Short bio">
        {(p) => (
          <Textarea
            {...p}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
          />
        )}
      </Field>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-4 accent-brand"
          checked={form.active}
          onChange={(e) => setForm({ ...form, active: e.target.checked })}
        />
        Can take bookings
      </label>
      <Button type="submit" size="lg" loading={save.isPending}>
        {staff ? 'Save changes' : 'Add team member'}
      </Button>
    </form>
  );
};
