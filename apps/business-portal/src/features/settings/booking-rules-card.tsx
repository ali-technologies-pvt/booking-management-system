import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiRequestError } from '@platform/sdk';
import { Button, Card, Field, Input, Notice } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

/** How close to the visit people can book, how far ahead, and the cancellation window. */
export const BookingRulesCard = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    noticeHours: String(business.booking.minNoticeMin / 60),
    bookingWindowDays: String(business.booking.bookingWindowDays),
    cancellationHours: String(business.booking.cancellationHours),
  });
  const save = useMutation({
    mutationFn: () =>
      api.updateBookingRules({
        minNoticeMin: Math.round(Number(form.noticeHours) * 60),
        bookingWindowDays: Number(form.bookingWindowDays),
        cancellationHours: Number(form.cancellationHours),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business'] }),
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <Card className="p-6">
      <h2 className="font-semibold text-ink">Booking rules</h2>
      <p className="mb-5 text-sm text-ink-muted">
        Applies to online bookings. Your team can always book from the calendar.
      </p>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {save.isSuccess ? <Notice tone="good">Booking rules saved.</Notice> : null}
        {error ? <Notice>{error.message}</Notice> : null}
        <Field label="Minimum notice (hours)" hint="No online bookings sooner than this">
          {(p) => (
            <Input
              {...p}
              required
              type="number"
              min={0}
              max={168}
              step={0.5}
              value={form.noticeHours}
              onChange={(e) => setForm({ ...form, noticeHours: e.target.value })}
            />
          )}
        </Field>
        <Field label="Book up to (days ahead)">
          {(p) => (
            <Input
              {...p}
              required
              type="number"
              min={1}
              max={365}
              value={form.bookingWindowDays}
              onChange={(e) => setForm({ ...form, bookingWindowDays: e.target.value })}
            />
          )}
        </Field>
        <Field label="Free cancellation until (hours before)">
          {(p) => (
            <Input
              {...p}
              required
              type="number"
              min={0}
              max={336}
              value={form.cancellationHours}
              onChange={(e) => setForm({ ...form, cancellationHours: e.target.value })}
            />
          )}
        </Field>
        <div>
          <Button type="submit" loading={save.isPending}>
            Save rules
          </Button>
        </div>
      </form>
    </Card>
  );
};
