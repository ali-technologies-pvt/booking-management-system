import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import type { DepositType, Service, Staff } from '@platform/contracts';
import { ApiRequestError, formatMoney, parseMoney, type ServiceDraft } from '@platform/sdk';
import { Button, Field, Input, Notice, Select, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { PhotoManager } from '../../components/photo-manager';
import { useBranches } from '../../app/branches';
import { BranchPrices, toRows, type BranchPriceRow } from './branch-prices';

interface PackageRow {
  key: string;
  id?: string;
  name: string;
  description: string;
  price: string;
  durationMin: string;
  active: boolean;
}

let rowCounter = 0;
const rowKey = () => `row-${(rowCounter += 1)}`;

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
  const [packages, setPackages] = useState<PackageRow[]>(
    () =>
      service?.packages.map((p) => ({
        key: p.id,
        id: p.id,
        name: p.name,
        description: p.description ?? '',
        price: toPriceText(p.priceMinor),
        durationMin: String(p.durationMin),
        active: p.active,
      })) ?? [],
  );
  const editPackage = (key: string, changes: Partial<PackageRow>) =>
    setPackages((rows) => rows.map((r) => (r.key === key ? { ...r, ...changes } : r)));
  const addPackage = () =>
    setPackages((rows) => [
      ...rows,
      {
        key: rowKey(),
        name: '',
        description: '',
        price: '',
        durationMin: form.durationMin || '60',
        active: true,
      },
    ]);
  const [localError, setLocalError] = useState<string | null>(null);
  const { branches, multi } = useBranches();
  const savedPrices = useQuery({
    queryKey: ['services', service?.id, 'branches'],
    queryFn: () => (service ? api.serviceBranches(service.id) : Promise.resolve([])),
    enabled: multi,
  });
  const [priceRows, setPriceRows] = useState<BranchPriceRow[] | null>(null);
  const rows = priceRows ?? (savedPrices.data ? toRows(branches, savedPrices.data) : null);

  const save = useMutation({
    mutationFn: async (draft: ServiceDraft) => {
      const saved = service
        ? await api.updateService(service.id, draft)
        : await api.createService(draft);
      if (multi && rows) {
        await api.setServiceBranches(
          saved.id,
          rows.map((r) => ({
            branchId: r.branchId,
            offered: r.offered,
            priceMinor: r.price.trim() ? parseMoney(r.price) : null,
          })),
        );
      }
      return saved;
    },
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
    const packageInputs = [];
    for (const row of packages) {
      const rowPrice = parseMoney(row.price);
      if (!row.name.trim()) return setLocalError('Give every package a name');
      if (rowPrice === null) return setLocalError(`Enter a price for ${row.name}`);
      packageInputs.push({
        id: row.id,
        name: row.name.trim(),
        description: row.description.trim() || null,
        priceMinor: rowPrice,
        durationMin: Number(row.durationMin),
        active: row.active,
      });
    }
    for (const row of rows ?? []) {
      if (row.price.trim() && parseMoney(row.price) === null) {
        const name = branches.find((b) => b.id === row.branchId)?.name ?? 'a branch';
        return setLocalError(`Enter a price for ${name}, for example 2500 or 45.50`);
      }
    }
    setLocalError(null);
    save.mutate({
      packages: packageInputs,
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
      <Field
        label={
          packages.length
            ? `Starting price (${business.homeCurrency})`
            : `Price (${business.homeCurrency})`
        }
        error={error?.fieldError('priceMinor')}
      >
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
            label={form.depositType === 'percent' ? 'Percent' : `Amount (${business.homeCurrency})`}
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
      <fieldset className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <legend className="text-sm font-semibold text-ink">Packages</legend>
            <p className="text-xs text-ink-muted">
              Options clients choose from, e.g. one area or three areas. Each has its own price and
              time. Without packages, the price above is used.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={<Plus className="size-3.5" />}
            onClick={addPackage}
            disabled={packages.length >= 20}
          >
            Add
          </Button>
        </div>
        {packages.map((row, index) => (
          <div
            key={row.key}
            className="flex flex-col gap-2 rounded-xl bg-surface p-3 ring-1 ring-line"
          >
            <div className="flex items-center gap-2">
              <span className="num grid size-6 shrink-0 place-items-center rounded-md bg-brand-soft text-xs font-bold text-brand-ink">
                {index + 1}
              </span>
              <Input
                aria-label="Package name"
                placeholder="e.g. Three areas"
                value={row.name}
                onChange={(e) => editPackage(row.key, { name: e.target.value })}
              />
              <button
                type="button"
                aria-label={`Remove ${row.name || 'package'}`}
                onClick={() => setPackages((rows) => rows.filter((r) => r.key !== row.key))}
                className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-faint transition hover:bg-surface-muted hover:text-ink"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
                Price ({business.homeCurrency})
                <Input
                  inputMode="decimal"
                  placeholder="0"
                  value={row.price}
                  onChange={(e) => editPackage(row.key, { price: e.target.value })}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
                Minutes
                <Input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={row.durationMin}
                  onChange={(e) => editPackage(row.key, { durationMin: e.target.value })}
                />
              </label>
            </div>
            <Input
              aria-label="Short description"
              placeholder="What is included (optional)"
              value={row.description}
              onChange={(e) => editPackage(row.key, { description: e.target.value })}
            />
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                className="size-3.5 accent-brand"
                checked={row.active}
                onChange={(e) => editPackage(row.key, { active: e.target.checked })}
              />
              Clients can book this package
            </label>
          </div>
        ))}
      </fieldset>
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-ink">Photos</p>
        {service ? (
          <PhotoManager serviceId={service.id} max={10} />
        ) : (
          <p className="rounded-xl bg-surface-muted px-3.5 py-3 text-sm text-ink-muted">
            Save the service first, then open it again to add photos.
          </p>
        )}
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
                  {multi ? (
                    <span className="ml-1 text-xs font-normal text-ink-faint">
                      · {branches.find((b) => b.id === member.branchId)?.name}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </fieldset>
      ) : null}
      {multi && rows ? (
        <BranchPrices
          branches={branches}
          rows={rows}
          basePriceMinor={parseMoney(form.price)}
          baseCurrency={business.homeCurrency}
          onChange={setPriceRows}
        />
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
          Clients will see {formatMoney(parseMoney(form.price) ?? 0, business.homeCurrency)}
        </p>
      ) : null}
    </form>
  );
};
