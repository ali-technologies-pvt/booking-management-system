import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import {
  complianceByCountry,
  complianceLabels,
  defaultCurrencyFor,
  taxDefaults,
  type Branch,
  type BranchInput,
  type Compliance,
  type Country,
  type Currency,
  type WorkingHours,
} from '@platform/contracts';
import { ApiRequestError, clockToMinutes, minutesToClock } from '@platform/sdk';
import { Button, Field, Input, Notice, Select } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';

export const countryNames: Record<Country, string> = {
  PK: 'Pakistan',
  GB: 'United Kingdom',
  US: 'United States',
};

/** Time zones offered per country; the US spans several. */
const zonesByCountry: Record<Country, { id: string; label: string }[]> = {
  PK: [{ id: 'Asia/Karachi', label: 'Pakistan (PKT)' }],
  GB: [{ id: 'Europe/London', label: 'UK (GMT / BST)' }],
  US: [
    { id: 'America/New_York', label: 'Eastern (New York)' },
    { id: 'America/Chicago', label: 'Central (Chicago)' },
    { id: 'America/Denver', label: 'Mountain (Denver)' },
    { id: 'America/Phoenix', label: 'Arizona (Phoenix)' },
    { id: 'America/Los_Angeles', label: 'Pacific (Los Angeles)' },
    { id: 'America/Anchorage', label: 'Alaska (Anchorage)' },
    { id: 'Pacific/Honolulu', label: 'Hawaii (Honolulu)' },
  ],
};

export const regionLabel: Record<Country, string> = {
  PK: 'Province',
  GB: 'County or region',
  US: 'State',
};

const weekdays = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

type DayHours = { open: boolean; start: string; end: string };

const toDays = (hours: WorkingHours[]): Record<number, DayHours> =>
  Object.fromEntries(
    weekdays.map(({ day }) => {
      const h = hours.find((x) => x.weekday === day);
      return [
        day,
        h
          ? { open: true, start: minutesToClock(h.startMin), end: minutesToClock(h.endMin) }
          : { open: false, start: '09:00', end: '18:00' },
      ];
    }),
  );

const Section = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <fieldset className="flex flex-col gap-4 rounded-2xl border border-line bg-canvas p-4">
    <legend className="px-1 text-[13px] font-bold tracking-wide text-ink uppercase">{title}</legend>
    {hint ? <p className="-mt-2 text-sm text-ink-faint">{hint}</p> : null}
    {children}
  </fieldset>
);

/** Add or edit a branch: where it is, its money and tax, opening hours, rooms and privacy rules. */
export const BranchForm = ({ branch, onDone }: { branch?: Branch; onDone: () => void }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const country0 = branch?.country ?? business.country;
  const [form, setForm] = useState({
    name: branch?.name ?? '',
    address: branch?.address ?? '',
    city: branch?.city ?? '',
    region: branch?.region ?? '',
    postalCode: branch?.postalCode ?? '',
    country: country0,
    timezone: branch?.timezone ?? zonesByCountry[country0][0]?.id ?? business.timezone,
    currency: branch?.currency ?? defaultCurrencyFor(country0),
    phone: branch?.phone ?? '',
    email: branch?.email ?? '',
    mapUrl: branch?.mapUrl ?? '',
    rooms: String(branch?.rooms ?? 0),
    active: branch?.active ?? true,
    taxName: branch?.taxName ?? taxDefaults[country0].taxName,
    taxRate: branch ? String(branch.taxRateBps / 100) : '0',
    taxNumber: branch?.taxNumber ?? '',
    pricesIncludeTax: branch?.pricesIncludeTax ?? true,
    compliance: branch?.compliance ?? complianceByCountry[country0],
    whatsappPhoneNumberId: branch?.whatsappPhoneNumberId ?? '',
    smsFrom: branch?.smsFrom ?? '',
  });
  const [ownHours, setOwnHours] = useState((branch?.openingHours.length ?? 0) > 0);
  const [days, setDays] = useState(() => toDays(branch?.openingHours ?? []));
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const changeCountry = (country: Country) =>
    setForm((f) => ({
      ...f,
      country,
      timezone: zonesByCountry[country].some((z) => z.id === f.timezone)
        ? f.timezone
        : (zonesByCountry[country][0]?.id ?? f.timezone),
      currency: defaultCurrencyFor(country),
      compliance: complianceByCountry[country],
      taxName:
        f.taxName && f.taxName !== taxDefaults[f.country].taxName
          ? f.taxName
          : taxDefaults[country].taxName,
    }));

  const save = useMutation({
    mutationFn: () => {
      const openingHours: WorkingHours[] = ownHours
        ? weekdays
            .filter(({ day }) => days[day]?.open)
            .map(({ day }) => ({
              weekday: day,
              startMin: clockToMinutes(days[day]?.start ?? '09:00'),
              endMin: clockToMinutes(days[day]?.end ?? '18:00'),
            }))
        : [];
      const input: BranchInput = {
        name: form.name,
        address: form.address,
        city: form.city,
        region: form.region,
        postalCode: form.postalCode,
        country: form.country,
        timezone: form.timezone,
        currency: form.currency,
        phone: form.phone,
        email: form.email,
        mapUrl: form.mapUrl,
        openingHours,
        rooms: Math.max(0, Math.round(Number(form.rooms) || 0)),
        active: form.active,
        taxName: form.taxName,
        taxRateBps: Math.round((Number(form.taxRate) || 0) * 100),
        taxNumber: form.taxNumber,
        pricesIncludeTax: form.pricesIncludeTax,
        compliance: form.compliance,
        whatsappPhoneNumberId: form.whatsappPhoneNumberId,
        smsFrom: form.smsFrom,
      };
      return branch ? api.updateBranch(branch.id, input) : api.createBranch(input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['branches'] });
      await queryClient.invalidateQueries({ queryKey: ['account'] });
      onDone();
    },
  });
  const error = save.error instanceof ApiRequestError ? save.error : null;
  const zones = zonesByCountry[form.country];

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      {error && error.fields.length === 0 ? <Notice>{error.message}</Notice> : null}
      {error && error.fields.length > 0 ? <Notice>Some fields need attention.</Notice> : null}

      <Section title="The branch">
        <Field
          label="Branch name"
          hint="Clients see this, e.g. DHA Lahore or Harley Street"
          error={error?.fieldError('name')}
        >
          {(p) => (
            <Input
              {...p}
              required
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Phone" error={error?.fieldError('phone')}>
            {(p) => (
              <Input
                {...p}
                inputMode="tel"
                placeholder="+92 42 3500 0000"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            )}
          </Field>
          <Field label="Email" error={error?.fieldError('email')}>
            {(p) => (
              <Input
                {...p}
                type="email"
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
              />
            )}
          </Field>
        </div>
      </Section>

      <Section title="Where it is">
        <Field label="Country">
          {(p) => (
            <Select
              {...p}
              value={form.country}
              onChange={(e) => changeCountry(e.target.value as Country)}
            >
              {(Object.keys(countryNames) as Country[]).map((c) => (
                <option key={c} value={c}>
                  {countryNames[c]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Street address" error={error?.fieldError('address')}>
          {(p) => (
            <Input {...p} value={form.address} onChange={(e) => set('address', e.target.value)} />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="City">
            {(p) => (
              <Input {...p} value={form.city} onChange={(e) => set('city', e.target.value)} />
            )}
          </Field>
          <Field label={regionLabel[form.country]}>
            {(p) => (
              <Input {...p} value={form.region} onChange={(e) => set('region', e.target.value)} />
            )}
          </Field>
          <Field label="Postcode">
            {(p) => (
              <Input
                {...p}
                value={form.postalCode}
                onChange={(e) => set('postalCode', e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field
          label="Google Maps link"
          hint="Optional. Without it, clients get a map search for the address."
          error={error?.fieldError('mapUrl')}
        >
          {(p) => (
            <Input
              {...p}
              type="url"
              placeholder="https://maps.app.goo.gl/..."
              value={form.mapUrl}
              onChange={(e) => set('mapUrl', e.target.value)}
            />
          )}
        </Field>
        <Field
          label="Time zone"
          hint="Bookings, reminders and reports use this branch's own clock."
        >
          {(p) => (
            <Select {...p} value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
              {zones.some((z) => z.id === form.timezone) ? null : (
                <option value={form.timezone}>{form.timezone}</option>
              )}
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Section>

      <Section
        title="Money and tax"
        hint="Prices at this branch are charged in its currency. Set each service's price here under Services."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Currency">
            {(p) => (
              <Select
                {...p}
                value={form.currency}
                onChange={(e) => set('currency', e.target.value as Currency)}
              >
                <option value="PKR">PKR, Pakistani rupee</option>
                <option value="GBP">GBP, British pound</option>
                <option value="USD">USD, US dollar</option>
              </Select>
            )}
          </Field>
          <Field label="Tax name" hint="e.g. GST, VAT or Sales tax">
            {(p) => (
              <Input {...p} value={form.taxName} onChange={(e) => set('taxName', e.target.value)} />
            )}
          </Field>
          <Field label="Tax rate (%)" error={error?.fieldError('taxRateBps')}>
            {(p) => (
              <Input
                {...p}
                type="number"
                min={0}
                max={50}
                step="0.01"
                value={form.taxRate}
                onChange={(e) => set('taxRate', e.target.value)}
              />
            )}
          </Field>
          <Field label="Tax number" hint="NTN, VAT number or EIN, for receipts">
            {(p) => (
              <Input
                {...p}
                value={form.taxNumber}
                onChange={(e) => set('taxNumber', e.target.value)}
              />
            )}
          </Field>
        </div>
        <label className="flex items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={form.pricesIncludeTax}
            onChange={(e) => set('pricesIncludeTax', e.target.checked)}
          />
          Prices already include tax
        </label>
      </Section>

      <Section title="Opening hours" hint="Nobody can be booked here while the branch is closed.">
        <label className="flex items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={ownHours}
            onChange={(e) => setOwnHours(e.target.checked)}
          />
          This branch has its own opening hours
        </label>
        {ownHours ? (
          <div className="flex flex-col gap-2">
            {weekdays.map(({ day, label }) => {
              const d = days[day] ?? { open: false, start: '09:00', end: '18:00' };
              const update = (patch: Partial<DayHours>) =>
                setDays((all) => ({ ...all, [day]: { ...d, ...patch } }));
              return (
                <div key={day} className="flex flex-wrap items-center gap-3">
                  <label className="flex w-20 items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={d.open}
                      onChange={(e) => update({ open: e.target.checked })}
                    />
                    {label}
                  </label>
                  {d.open ? (
                    <div className="flex items-center gap-2">
                      <Input
                        type="time"
                        aria-label={`${label} opens`}
                        className="w-32"
                        value={d.start}
                        onChange={(e) => update({ start: e.target.value })}
                      />
                      <span className="text-sm text-ink-faint">to</span>
                      <Input
                        type="time"
                        aria-label={`${label} closes`}
                        className="w-32"
                        value={d.end}
                        onChange={(e) => update({ end: e.target.value })}
                      />
                    </div>
                  ) : (
                    <span className="text-sm text-ink-faint">Closed</span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">The team's own working hours decide.</p>
        )}
        <Field
          label="Treatment rooms"
          hint="How many clients can be seen at the same time. 0 means no limit."
        >
          {(p) => (
            <Input
              {...p}
              type="number"
              min={0}
              max={500}
              className="w-32"
              value={form.rooms}
              onChange={(e) => set('rooms', e.target.value)}
            />
          )}
        </Field>
      </Section>

      <Section
        title="Patient privacy"
        hint="Which rules apply to patient records seen at this branch."
      >
        <div className="grid gap-2">
          {(['hipaa', 'uk_gdpr', 'pk_pdpa', 'none'] as Compliance[]).map((c) => (
            <label
              key={c}
              className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${form.compliance === c ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}
            >
              <input
                type="radio"
                name="compliance"
                className="mt-1 size-4 accent-brand"
                checked={form.compliance === c}
                onChange={() => set('compliance', c)}
              />
              <span>
                <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  <ShieldCheck className="size-4" /> {complianceLabels[c].name}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {complianceLabels[c].detail}
                </span>
              </span>
            </label>
          ))}
        </div>
      </Section>

      <Section
        title="WhatsApp and SMS sender"
        hint="Optional. Leave empty to use the business's own number. Our team sets these up with you."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="WhatsApp Phone Number ID"
            hint="From WhatsApp Manager, for this branch's number"
            error={error?.fieldError('whatsappPhoneNumberId')}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={form.whatsappPhoneNumberId}
                onChange={(e) => set('whatsappPhoneNumberId', e.target.value)}
              />
            )}
          </Field>
          <Field
            label="SMS sender"
            hint="A number like +442071234567 or a name like GLOWDHA"
            error={error?.fieldError('smsFrom')}
          >
            {(p) => (
              <Input {...p} value={form.smsFrom} onChange={(e) => set('smsFrom', e.target.value)} />
            )}
          </Field>
        </div>
      </Section>

      {branch && !branch.isDefault ? (
        <label className="flex items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4 accent-brand"
            checked={form.active}
            onChange={(e) => set('active', e.target.checked)}
          />
          Open for bookings
        </label>
      ) : null}

      <Button type="submit" size="lg" loading={save.isPending}>
        {branch ? 'Save branch' : 'Add branch'}
      </Button>
    </form>
  );
};
