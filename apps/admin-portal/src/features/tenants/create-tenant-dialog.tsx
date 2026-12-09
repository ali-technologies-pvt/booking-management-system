import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import type { Country, CreateTenantInput } from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import { Button, Dialog, Field, Input, Notice, Select } from '@platform/ui';
import { useSignedIn } from '../../app/session';
import { OneTimePassword } from '../../components/bits';
import { countryNames } from '../../lib/format';

const zoneByCountry: Record<Country, string> = {
  US: 'America/New_York',
  GB: 'Europe/London',
  PK: 'Asia/Karachi',
};

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

/** Creates a business for a customer, with its owner account and a one-time password. */
export const CreateTenantDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const plans = useQuery({
    queryKey: ['platform', 'plans'],
    queryFn: () => api.plans(),
    enabled: open,
  });
  const settings = useQuery({
    queryKey: ['platform', 'settings'],
    queryFn: () => api.settings(),
    enabled: open,
  });
  const [form, setForm] = useState<CreateTenantInput>({
    businessName: '',
    slug: '',
    country: 'PK',
    timezone: zoneByCountry.PK,
    ownerName: '',
    ownerEmail: '',
    planId: null,
    trialDays: 14,
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [created, setCreated] = useState<{ id: string; password: string | null } | null>(null);

  const create = useMutation({
    mutationFn: (input: CreateTenantInput) => api.createTenant(input),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      if (result.temporaryPassword && result.tenant) {
        setCreated({ id: result.tenant.id, password: result.temporaryPassword });
      } else if (result.tenant) {
        void navigate(`/businesses/${result.tenant.id}`);
        onClose();
      }
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate({
      ...form,
      planId: form.planId ?? settings.data?.defaultPlanId ?? null,
    });
  };
  const close = () => {
    setCreated(null);
    create.reset();
    onClose();
  };

  return (
    <Dialog open={open} title={created ? 'Business created' : 'New business'} onClose={close}>
      {created ? (
        <div className="flex flex-col gap-4">
          {created.password ? (
            <OneTimePassword password={created.password} who={form.ownerName} />
          ) : null}
          <p className="text-sm text-ink-muted">
            {form.ownerName} signs in at the Business Portal with {form.ownerEmail}, the web address{' '}
            {form.slug} and this password.
          </p>
          <div className="flex justify-end">
            <Button
              onClick={() => {
                const id = created.id;
                close();
                void navigate(`/businesses/${id}`);
              }}
            >
              Open business
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          {create.error instanceof ApiRequestError ? <Notice>{create.error.message}</Notice> : null}
          <Field label="Business name">
            {(p) => (
              <Input
                {...p}
                required
                value={form.businessName}
                onChange={(e) =>
                  setForm({
                    ...form,
                    businessName: e.target.value,
                    slug: slugTouched ? form.slug : toSlug(e.target.value),
                  })
                }
              />
            )}
          </Field>
          <Field label="Web address" hint="Used in their booking link and to sign in.">
            {(p) => (
              <Input
                {...p}
                required
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm({ ...form, slug: e.target.value.toLowerCase() });
                }}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Country">
              {(p) => (
                <Select
                  {...p}
                  value={form.country}
                  onChange={(e) => {
                    const country = e.target.value as Country;
                    setForm({ ...form, country, timezone: zoneByCountry[country] });
                  }}
                >
                  {(Object.keys(countryNames) as Country[]).map((c) => (
                    <option key={c} value={c}>
                      {countryNames[c]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Time zone">
              {(p) => (
                <Input
                  {...p}
                  required
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                />
              )}
            </Field>
            <Field label="Owner name">
              {(p) => (
                <Input
                  {...p}
                  required
                  value={form.ownerName}
                  onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
                />
              )}
            </Field>
            <Field label="Owner email">
              {(p) => (
                <Input
                  {...p}
                  type="email"
                  required
                  value={form.ownerEmail}
                  onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                />
              )}
            </Field>
            <Field label="Plan">
              {(p) => (
                <Select
                  {...p}
                  value={form.planId ?? settings.data?.defaultPlanId ?? ''}
                  onChange={(e) => setForm({ ...form, planId: e.target.value || null })}
                >
                  {plans.data?.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Free trial, days" hint="0 starts paid straight away.">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={0}
                  max={90}
                  value={form.trialDays}
                  onChange={(e) => setForm({ ...form, trialDays: Number(e.target.value) })}
                />
              )}
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create business
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
};
