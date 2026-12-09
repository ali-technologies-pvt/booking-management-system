import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { KeyRound } from 'lucide-react';
import { ApiRequestError } from '@platform/sdk';
import { Button, Dialog, Field, Input, Notice } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** A key button that opens "Change your password", so a new login can swap its one-time password. */
export const ChangePasswordButton = () => {
  const { api } = useSignedIn();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ current: '', next: '' });
  const change = useMutation({
    mutationFn: () => api.changePassword(form.current, form.next),
    onSuccess: () => setForm({ current: '', next: '' }),
  });
  const error = change.error instanceof ApiRequestError ? change.error : null;
  const close = () => {
    setOpen(false);
    change.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    change.mutate();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid size-9 place-items-center rounded-xl"
        title="Change password"
        aria-label="Change password"
      >
        <KeyRound className="size-4" />
      </button>
      <Dialog open={open} title="Change your password" onClose={close}>
        {change.isSuccess ? (
          <div className="flex flex-col gap-4">
            <Notice tone="good">Your password is changed. Use it next time you sign in.</Notice>
            <Button onClick={close}>Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
            <Field label="Current password" error={error?.fieldError('currentPassword')}>
              {(p) => (
                <Input
                  {...p}
                  required
                  type="password"
                  autoComplete="current-password"
                  value={form.current}
                  onChange={(e) => setForm({ ...form, current: e.target.value })}
                />
              )}
            </Field>
            <Field
              label="New password"
              hint="At least 8 characters"
              error={error?.fieldError('newPassword')}
            >
              {(p) => (
                <Input
                  {...p}
                  required
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                  value={form.next}
                  onChange={(e) => setForm({ ...form, next: e.target.value })}
                />
              )}
            </Field>
            <Button type="submit" size="lg" loading={change.isPending}>
              Change password
            </Button>
          </form>
        )}
      </Dialog>
    </>
  );
};
