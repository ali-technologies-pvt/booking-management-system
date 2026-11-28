import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Staff } from '@platform/contracts';
import { localToUtc } from '@platform/scheduling';
import { ApiRequestError, addDaysTo, todayIn } from '@platform/sdk';
import { Button, Field, Input, Notice } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

/** Whole days off (holiday, sick day). Existing bookings stay; new ones are blocked. */
export const TimeOffForm = ({ staff, onDone }: { staff: Staff; onDone: () => void }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const today = todayIn(business.timezone);
  const [form, setForm] = useState({ from: today, to: today, reason: '' });
  const [localError, setLocalError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      api.addTimeOff(staff.id, {
        startsAt: new Date(localToUtc(form.from, 0, business.timezone)).toISOString(),
        endsAt: new Date(localToUtc(addDaysTo(form.to, 1), 0, business.timezone)).toISOString(),
        reason: form.reason.trim() || null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['availability'] });
      onDone();
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.to < form.from) return setLocalError('The last day must be on or after the first day');
    setLocalError(null);
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {localError ? <Notice>{localError}</Notice> : null}
      {save.error instanceof ApiRequestError ? <Notice>{save.error.message}</Notice> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label="First day">
          {(p) => (
            <Input
              {...p}
              required
              type="date"
              min={today}
              value={form.from}
              onChange={(e) =>
                setForm({
                  ...form,
                  from: e.target.value,
                  to: e.target.value > form.to ? e.target.value : form.to,
                })
              }
            />
          )}
        </Field>
        <Field label="Last day">
          {(p) => (
            <Input
              {...p}
              required
              type="date"
              min={form.from}
              value={form.to}
              onChange={(e) => setForm({ ...form, to: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Reason" hint="Only your team sees this">
        {(p) => (
          <Input
            {...p}
            placeholder="e.g. Annual leave"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={save.isPending}>
        Block these days
      </Button>
    </form>
  );
};
