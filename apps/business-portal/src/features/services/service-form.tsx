import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DepositType, Service, Staff } from '@platform/contracts';
import { ApiRequestError, formatMoney, parseMoney, type ServiceDraft } from '@platform/sdk';
import { Button, Field, Input, Notice, Select, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

const toPriceText = (minor: number) => (minor / 100).toFixed(2).replace(/\.00$/, '');

/** Create or edit one service. Prices are typed as normal money ("2500" or "45.50"). */
export const ServiceForm = ({
  service,
  staff,
  onDone,
}: {
  service?: Service;
  staff: Staff[];
  onDone: () => void;
}) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: service?.name ?? '',
    category: service?.category ?? '',
    description: service?.description ?? '',
    durationMin: String(service?.durationMin ?? 60),
    bufferAfterMin: String(service?.bufferAfterMin ?? 0),
    price: service ? toPriceText(service.priceMinor) : '',
    depositType: service?.depositType ?? ('none' as DepositType),
    deposit: service
      ? service.depositType === 'fixed'
        ? toPriceText(service.depositValue)
        : String(service.depositValue)
      : '',
    staffIds: service?.staffIds ?? staff.map((s) => s.id),
    active: service?.active ?? true,
  });
  const [localError, setLocalError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (draft: ServiceDraft) =>
      service ? api.updateService(service.id, draft) : api.createService(draft),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['services'] });
      onDone();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const priceMinor = parseMoney(form.price);
    if (priceMinor === null) return setLocalError('Enter a price, for example 2500 or 45.50');
    let depositValue = 0;
    if (form.depositType === 'fixed') {
      const parsed = parseMoney(form.deposit);
      if (parsed === null) return setLocalError('Enter the deposit amount');
      depositValue = parsed;
    } else if (form.depositType === 'percent') {
      depositValue = Math.round(Number(form.deposit));
    }
    setLocalError(null);
    save.mutate({
      name: form.name,
      category: form.category.trim() || null,
      description: form.description.trim() || null,
      durationMin: Number(form.durationMin),
      bufferAfterMin: Number(form.bufferAfterMin),
      priceMinor,
      depositType: form.depositType,
      depositValue,
      staffIds: form.staffIds,
      active: form.active,
    });
  };

  const toggleStaff = (id: string) =>
    setForm({
      ...form,
      staffIds: form.staffIds.includes(id)
        ? form.staffIds.filter((s) => s !== id)
        : [...form.staffIds, id],
    });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {localError ? <Notice>{localError}</Notice> : null}
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <Field label="Service name" error={error?.fieldError('name')}>
        {(p) => (
          <Input
            {...p}
            required
            placeholder="e.g. Hydrafacial"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Category" hint="Groups services on your booking page, e.g. Facials">
        {(p) => (
          <Input
            {...p}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Duration (minutes)" error={error?.fieldError('durationMin')}>
          {(p) => (
            <Input
              {...p}
              required
              type="number"
              min={5}
              max={480}
              step={5}
              value={form.durationMin}
              onChange={(e) => setForm({ ...form, durationMin: e.target.value })}
            />
          )}
        </Field>
        <Field label="Clean-up after (min)" hint="Blocks time after each visit">
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              max={120}
              step={5}
              value={form.bufferAfterMin}
              onChange={(e) => setForm({ ...form, bufferAfterMin: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label={`Price (${business.currency})`} error={error?.fieldError('priceMinor')}>
        {(p) => (
          <Input
            {...p}
            required
            inputMode="decimal"
            placeholder="0"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: e.target.value })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Deposit">
          {(p) => (
            <Select
              {...p}
              value={form.depositType}
              onChange={(e) => setForm({ ...form, depositType: e.target.value as DepositType })}
            >
              <option value="none">No deposit</option>
              <option value="fixed">Fixed amount</option>
              <option value="percent">Percent of price</option>
            </Select>
          )}
        </Field>
        {form.depositType !== 'none' ? (
          <Field
            label={form.depositType === 'percent' ? 'Percent' : `Amount (${business.currency})`}
            error={error?.fieldError('depositValue')}
          >
            {(p) => (
              <Input
                {...p}
                required
                inputMode="decimal"
                value={form.deposit}
                onChange={(e) => setForm({ ...form, deposit: e.target.value })}
              />
            )}
          </Field>
        ) : null}
      </div>
      <Field label="Description" hint="Shown to clients before they book">
        {(p) => (
          <Textarea
            {...p}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        )}
      </Field>
      {staff.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-ink">Who offers it</legend>
          <div className="flex flex-wrap gap-2">
            {staff.map((member) => {
              const on = form.staffIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleStaff(member.id)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition ${
                    on
                      ? 'bg-brand-soft text-brand-ink ring-brand/40'
                      : 'text-ink-muted ring-line hover:bg-surface-muted'
                  }`}
                >
                  {member.displayName}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      <label className="flex items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-4 accent-brand"
          checked={form.active}
          onChange={(e) => setForm({ ...form, active: e.target.checked })}
        />
        Show on my booking page
      </label>
      <Button type="submit" size="lg" loading={save.isPending}>
        {service ? 'Save changes' : 'Add service'}
      </Button>
      {form.price && parseMoney(form.price) !== null ? (
        <p className="text-center text-xs text-ink-faint">
          Clients will see {formatMoney(parseMoney(form.price) ?? 0, business.currency)}
        </p>
      ) : null}
    </form>
  );
};
