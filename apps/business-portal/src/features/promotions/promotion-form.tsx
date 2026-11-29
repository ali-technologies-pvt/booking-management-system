import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DiscountType, Promotion, PromotionInput } from '@platform/contracts';
import { ApiRequestError, parseMoney } from '@platform/sdk';
import { Button, Field, Input, Notice, Select } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

const toDay = (instant: string | null) => (instant ? instant.slice(0, 10) : '');
const toMoneyText = (minor: number) => (minor / 100).toFixed(2).replace(/\.00$/, '');

/** Create or edit one promo code. A fixed amount is typed as normal money ("5" or "7.50"). */
export const PromotionForm = ({
  promotion,
  onDone,
}: {
  promotion?: Promotion;
  onDone: () => void;
}) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    code: promotion?.code ?? '',
    discountType: promotion?.discountType ?? ('percent' as DiscountType),
    value: promotion
      ? promotion.discountType === 'fixed'
        ? toMoneyText(promotion.value)
        : String(promotion.value)
      : '',
    startsOn: toDay(promotion?.startsAt ?? null),
    endsOn: toDay(promotion?.endsAt ?? null),
    maxUses: promotion?.maxUses ? String(promotion.maxUses) : '',
    active: promotion?.active ?? true,
  });
  const [localError, setLocalError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (input: PromotionInput) =>
      promotion ? api.updatePromotion(promotion.id, input) : api.createPromotion(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['promotions'] });
      onDone();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value =
      form.discountType === 'fixed' ? parseMoney(form.value) : Math.round(Number(form.value));
    if (!value || value <= 0) return setLocalError('Enter how much the code takes off');
    setLocalError(null);
    save.mutate({
      code: form.code,
      discountType: form.discountType,
      value,
      startsAt: form.startsOn ? `${form.startsOn}T00:00:00.000Z` : null,
      endsAt: form.endsOn ? `${form.endsOn}T23:59:59.000Z` : null,
      maxUses: form.maxUses ? Math.round(Number(form.maxUses)) : null,
      active: form.active,
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {localError ? <Notice>{localError}</Notice> : null}
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <Field
        label="Code"
        hint="What clients type, for example WELCOME10"
        error={error?.fieldError('code')}
      >
        {(p) => (
          <Input
            {...p}
            required
            autoCapitalize="characters"
            placeholder="WELCOME10"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Takes off">
          {(p) => (
            <Select
              {...p}
              value={form.discountType}
              onChange={(e) => setForm({ ...form, discountType: e.target.value as DiscountType })}
            >
              <option value="percent">A percent</option>
              <option value="fixed">A fixed amount</option>
            </Select>
          )}
        </Field>
        <Field
          label={form.discountType === 'percent' ? 'Percent' : `Amount (${business.currency})`}
          error={error?.fieldError('value')}
        >
          {(p) => (
            <Input
              {...p}
              required
              inputMode="decimal"
              value={form.value}
              onChange={(e) => setForm({ ...form, value: e.target.value })}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts" hint="Optional">
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.startsOn}
              onChange={(e) => setForm({ ...form, startsOn: e.target.value })}
            />
          )}
        </Field>
        <Field label="Ends" hint="Optional, last day included" error={error?.fieldError('endsAt')}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.endsOn}
              onChange={(e) => setForm({ ...form, endsOn: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Limit" hint="How many bookings can use it. Leave empty for no limit.">
        {(p) => (
          <Input
            {...p}
            type="number"
            min={1}
            value={form.maxUses}
            onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
          />
        )}
      </Field>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={form.active}
          onChange={(e) => setForm({ ...form, active: e.target.checked })}
        />
        Active (clients can use it)
      </label>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" type="button" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save code
        </Button>
      </div>
    </form>
  );
};
