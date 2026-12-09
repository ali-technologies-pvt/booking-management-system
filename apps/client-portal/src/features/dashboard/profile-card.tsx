import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError, toE164 } from '@platform/sdk';
import { Button, Card, Field, Input, Notice, PhotoPicker } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';
import { mediaUrl } from '../../lib/config';

const errorOf = (error: unknown) => (error instanceof ApiRequestError ? error : null);

/** The client's photo, name and mobile number, saved to their account. */
export const ProfileCard = ({
  name,
  phone,
  photo,
}: {
  name: string;
  phone: string;
  photo: string | null;
}) => {
  const { api, tenant } = useTenant();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name, phone });
  const save = useMutation({
    mutationFn: () =>
      api.updateAccount({ name: form.name, phone: toE164(form.phone, tenant.country) }),
    onSuccess: (customer) => queryClient.setQueryData(['account', 'me'], customer),
  });
  const error = errorOf(save.error);
  return (
    <Card className="p-5">
      <h2 className="mb-4 font-semibold text-ink">Your details</h2>
      <div className="mb-5">
        <PhotoPicker
          name={name}
          src={photo ? mediaUrl(photo) : null}
          onPick={async (file) =>
            queryClient.setQueryData(['account', 'me'], await api.uploadAccountPhoto(file))
          }
          onRemove={async () =>
            queryClient.setQueryData(['account', 'me'], await api.removeAccountPhoto())
          }
        />
      </div>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {save.isSuccess ? <Notice tone="good">Saved.</Notice> : null}
        {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
        <Field label="Name" error={error?.fieldError('name')}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Mobile number" error={error?.fieldError('phone')}>
          {(p) => (
            <Input
              {...p}
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Save details
        </Button>
      </form>
    </Card>
  );
};
