import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { Trash2 } from 'lucide-react';
import type { TenantDetail } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Field, Input, Notice, Panel } from '@platform/ui';
import { useSignedIn } from '../../app/session';

/** Rename the business or change its web address, and the delete button. */
export const TenantManageTab = ({ tenant }: { tenant: TenantDetail }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState(tenant.name);
  const [slug, setSlug] = useState(tenant.slug);
  const [confirm, setConfirm] = useState('');

  const save = useMutation({
    mutationFn: () => api.updateTenant(tenant.id, { name: name.trim(), slug: slug.trim() }),
    onSuccess: (next) => {
      queryClient.setQueryData(['platform', 'tenant', tenant.id], next);
      void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.deleteTenant(tenant.id, confirm),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      void navigate('/businesses', { replace: true });
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Details" subtitle="Changing the web address breaks links already shared.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          {save.error instanceof ApiRequestError ? <Notice>{save.error.message}</Notice> : null}
          {save.isSuccess ? <Notice tone="good">Saved.</Notice> : null}
          <Field label="Business name">
            {(p) => (
              <Input {...p} required value={name} onChange={(e) => setName(e.target.value)} />
            )}
          </Field>
          <Field label="Web address" hint="Lowercase letters, numbers and dashes.">
            {(p) => (
              <Input
                {...p}
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
              />
            )}
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={save.isPending}>
              Save details
            </Button>
          </div>
        </form>
      </Panel>

      <Panel title="Delete this business" className="border-bad/40">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-ink-muted">
            Removes the business, its bookings, clients, services and team accounts that belong to
            no other business. This cannot be undone. The audit log keeps a record that it existed.
            To keep the data, suspend the business instead.
          </p>
          {remove.error instanceof ApiRequestError ? <Notice>{remove.error.message}</Notice> : null}
          <Field label={`Type ${tenant.slug} to confirm`}>
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end">
            <Button
              variant="danger"
              icon={<Trash2 className="size-4" />}
              disabled={confirm.trim().toLowerCase() !== tenant.slug}
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              Delete forever
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
};
