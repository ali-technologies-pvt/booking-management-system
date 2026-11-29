import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fromPrice } from '@platform/contracts';
import { localToUtc } from '@platform/scheduling';
import { ApiRequestError, clockToMinutes, dialCode, formatMoney, toE164 } from '@platform/sdk';
import { Button, Field, Input, Notice, Select, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

export interface BookingPrefill {
  date: string;
  time: string;
  staffId?: string;
}

/** Reception books a phone call or walk-in. The server still refuses double bookings. */
export const NewBookingForm = ({
  prefill,
  onDone,
}: {
  prefill: BookingPrefill;
  onDone: () => void;
}) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.staff() });

  const [form, setForm] = useState({
    serviceId: '',
    packageId: '',
    staffId: prefill.staffId ?? '',
    date: prefill.date,
    time: prefill.time,
    name: '',
    phone: '',
    email: '',
    notes: '',
    allowOutsideHours: false,
  });

  const activeServices = (services.data ?? []).filter((s) => s.active);
  const service = activeServices.find((s) => s.id === form.serviceId);
  const packages = service?.packages.filter((p) => p.active) ?? [];
  const eligibleStaff = (staff.data ?? []).filter(
    (s) => s.active && (!service || service.staffIds.includes(s.id)),
  );

  const book = useMutation({
    mutationFn: () =>
      api.createAppointment({
        serviceId: form.serviceId,
        packageId: form.packageId || null,
        staffId: form.staffId,
        startsAt: new Date(
          localToUtc(form.date, clockToMinutes(form.time), business.timezone),
        ).toISOString(),
        client: {
          name: form.name,
          phone: toE164(form.phone, business.country),
          email: form.email,
          marketingConsent: false,
        },
        notes: form.notes.trim() || null,
        allowOutsideHours: form.allowOutsideHours,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['appointments'] });
      onDone();
    },
  });
  const error = book.error instanceof ApiRequestError ? book.error : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    book.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      <Field label="Service" error={error?.fieldError('serviceId')}>
        {(p) => (
          <Select
            {...p}
            required
            value={form.serviceId}
            onChange={(e) => {
              const next = activeServices.find((s) => s.id === e.target.value);
              const keepStaff = next && next.staffIds.includes(form.staffId);
              setForm({
                ...form,
                serviceId: e.target.value,
                packageId: next?.packages.find((p) => p.active)?.id ?? '',
                staffId: keepStaff ? form.staffId : (next?.staffIds[0] ?? ''),
              });
            }}
          >
            <option value="" disabled>
              Choose a service
            </option>
            {activeServices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.packages.some((p) => p.active)
                  ? ` (from ${formatMoney(fromPrice(s), s.currency)})`
                  : ` (${s.durationMin} min, ${formatMoney(s.priceMinor, s.currency)})`}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {packages.length ? (
        <Field label="Package" error={error?.fieldError('packageId')}>
          {(p) => (
            <Select
              {...p}
              required
              value={form.packageId}
              onChange={(e) => setForm({ ...form, packageId: e.target.value })}
            >
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {pkg.name} ({pkg.durationMin} min,{' '}
                  {formatMoney(pkg.priceMinor, business.currency)})
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : null}
      <Field label="With" error={error?.fieldError('staffId')}>
        {(p) => (
          <Select
            {...p}
            required
            value={form.staffId}
            onChange={(e) => setForm({ ...form, staffId: e.target.value })}
          >
            <option value="" disabled>
              Choose a team member
            </option>
            {eligibleStaff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.displayName}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          {(p) => (
            <Input
              {...p}
              required
              type="date"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          )}
        </Field>
        <Field label="Time" error={error?.fieldError('startsAt')}>
          {(p) => (
            <Input
              {...p}
              required
              type="time"
              step={300}
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Client name" error={error?.fieldError('client.name')}>
        {(p) => (
          <Input
            {...p}
            required
            autoComplete="off"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Mobile number"
          hint={`Local numbers get ${dialCode[business.country]} added`}
          error={error?.fieldError('client.phone')}
        >
          {(p) => (
            <Input
              {...p}
              required
              type="tel"
              inputMode="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          )}
        </Field>
        <Field label="Email" error={error?.fieldError('client.email')}>
          {(p) => (
            <Input
              {...p}
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Notes" hint="Only your team sees this">
        {(p) => (
          <Textarea
            {...p}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        )}
      </Field>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-brand"
          checked={form.allowOutsideHours}
          onChange={(e) => setForm({ ...form, allowOutsideHours: e.target.checked })}
        />
        <span>
          Allow outside working hours
          <span className="block text-ink-faint">It will still never overlap another booking.</span>
        </span>
      </label>
      <Button type="submit" size="lg" loading={book.isPending}>
        Book appointment
      </Button>
    </form>
  );
};
