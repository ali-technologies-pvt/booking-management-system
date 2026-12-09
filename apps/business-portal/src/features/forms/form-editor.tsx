import clsx from 'clsx';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Eye,
  ListPlus,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  displayOnlyFieldTypes,
  formFieldTypeLabel,
  formFieldTypeSchema,
  formKindSchema,
  saveFormInputSchema,
  type FormAnswers,
  type FormField,
  type FormFieldType,
  type FormKind,
  type FormTemplate,
  type SaveFormValues,
} from '@platform/contracts';
import { ApiRequestError } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  ClientFormView,
  Input,
  Notice,
  Segmented,
  Select,
  Skeleton,
  Textarea,
  prefilledAnswers,
} from '@platform/ui';
import { useBranches } from '../../app/branches';
import { useSignedIn } from '../../app/session';
import { KindChip, kindStyle } from './form-kinds';

type Draft = SaveFormValues;

const blankDraft = (): Draft => ({
  kind: 'consent',
  title: '',
  intro: '',
  fields: [],
  signature: true,
  audience: { serviceIds: null, branchIds: null },
  validForDays: null,
  active: true,
  resignOlderVersions: false,
});

const draftOf = (form: FormTemplate): Draft => ({
  kind: form.kind,
  title: form.title,
  intro: form.intro,
  fields: form.fields,
  signature: form.signature,
  audience: form.audience,
  validForDays: form.validForDays,
  active: form.active,
  resignOlderVersions: false,
});

const contentKey = (d: Draft) =>
  JSON.stringify({ k: d.kind, t: d.title, i: d.intro, f: d.fields, s: d.signature });

const newFieldId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const newField = (type: FormFieldType): FormField => ({
  id: newFieldId(),
  type,
  label:
    type === 'heading'
      ? 'Section title'
      : type === 'paragraph'
        ? 'Some text for the client to read.'
        : type === 'checkbox'
          ? 'I confirm the information above is correct.'
          : '',
  help: null,
  required: !displayOnlyFieldTypes.includes(type),
  options: type === 'single_choice' || type === 'multi_choice' ? ['Option 1', 'Option 2'] : [],
  detailsWhen: type === 'yes_no' ? 'yes' : null,
  prefill: null,
});

const Switch = ({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
}) => (
  <label className="flex cursor-pointer items-start justify-between gap-4">
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-ink">{label}</span>
      {hint ? <span className="block text-sm text-ink-faint">{hint}</span> : null}
    </span>
    <span className="relative mt-0.5 inline-flex shrink-0">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden
        className="h-6 w-11 rounded-full bg-surface-muted ring-1 ring-line transition peer-checked:bg-brand peer-checked:ring-brand peer-focus-visible:ring-4 peer-focus-visible:ring-brand/20"
      />
      <span
        aria-hidden
        className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5"
      />
    </span>
  </label>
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
  <Card className="flex flex-col gap-4 p-5 sm:p-6">
    <div>
      <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
      {hint ? <p className="mt-0.5 text-sm text-ink-faint">{hint}</p> : null}
    </div>
    {children}
  </Card>
);

/** One question in the builder. */
const FieldCard = ({
  field,
  index,
  count,
  onChange,
  onMove,
  onCopy,
  onRemove,
}: {
  field: FormField;
  index: number;
  count: number;
  onChange: (next: FormField) => void;
  onMove: (by: -1 | 1) => void;
  onCopy: () => void;
  onRemove: () => void;
}) => {
  const set = (patch: Partial<FormField>) => onChange({ ...field, ...patch });
  const display = displayOnlyFieldTypes.includes(field.type);
  const choice = field.type === 'single_choice' || field.type === 'multi_choice';
  const iconButton =
    'grid size-8 place-items-center rounded-lg text-ink-faint transition hover:bg-surface-muted hover:text-ink disabled:opacity-30';

  return (
    <li className="rounded-2xl border border-line bg-surface p-4 transition hover:border-ink-faint/40">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="num grid size-7 place-items-center rounded-lg bg-surface-muted text-xs font-bold text-ink-muted">
          {index + 1}
        </span>
        <Select
          aria-label="Question type"
          className="h-9 w-auto py-1 text-sm"
          value={field.type}
          onChange={(e) => {
            const type = e.target.value as FormFieldType;
            const fresh = newField(type);
            set({
              type,
              required: displayOnlyFieldTypes.includes(type) ? false : field.required,
              options:
                type === 'single_choice' || type === 'multi_choice'
                  ? field.options.length >= 2
                    ? field.options
                    : fresh.options
                  : [],
              detailsWhen: type === 'yes_no' ? field.detailsWhen : null,
              prefill: type === 'short_text' ? field.prefill : null,
            });
          }}
        >
          {formFieldTypeSchema.options.map((t) => (
            <option key={t} value={t}>
              {formFieldTypeLabel[t]}
            </option>
          ))}
        </Select>
        {!display ? (
          <label className="ml-1 flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-muted">
            <input
              type="checkbox"
              checked={field.required}
              onChange={(e) => set({ required: e.target.checked })}
              className="size-4 accent-[var(--color-brand)]"
            />
            Required
          </label>
        ) : null}
        <span className="ml-auto flex items-center">
          <button
            type="button"
            className={iconButton}
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label="Move up"
          >
            <ArrowUp className="size-4" />
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={index === count - 1}
            onClick={() => onMove(1)}
            aria-label="Move down"
          >
            <ArrowDown className="size-4" />
          </button>
          <button type="button" className={iconButton} onClick={onCopy} aria-label="Duplicate">
            <Copy className="size-4" />
          </button>
          <button
            type="button"
            className={clsx(iconButton, 'hover:text-bad')}
            onClick={onRemove}
            aria-label="Remove"
          >
            <Trash2 className="size-4" />
          </button>
        </span>
      </div>

      {field.type === 'paragraph' ? (
        <Textarea
          aria-label="Text"
          rows={4}
          value={field.label}
          onChange={(e) => set({ label: e.target.value })}
        />
      ) : (
        <Input
          aria-label={field.type === 'heading' ? 'Section title' : 'Question'}
          placeholder={field.type === 'heading' ? 'Section title' : 'Write the question'}
          className={field.type === 'heading' ? 'font-semibold' : undefined}
          value={field.label}
          onChange={(e) => set({ label: e.target.value })}
        />
      )}

      {!display ? (
        <Input
          aria-label="Hint for the client"
          placeholder="Hint under the question (optional)"
          className="mt-2 text-sm"
          value={field.help ?? ''}
          onChange={(e) => set({ help: e.target.value || null })}
        />
      ) : null}

      {choice ? (
        <div className="mt-3 flex flex-col gap-2">
          {field.options.map((option, i) => (
            <div key={i} className="flex items-center gap-2">
              <span
                aria-hidden
                className={clsx(
                  'size-4 shrink-0 border-2 border-line',
                  field.type === 'multi_choice' ? 'rounded' : 'rounded-full',
                )}
              />
              <Input
                aria-label={`Choice ${i + 1}`}
                className="h-9 py-1 text-sm"
                value={option}
                onChange={(e) =>
                  set({ options: field.options.map((o, j) => (j === i ? e.target.value : o)) })
                }
              />
              <button
                type="button"
                className={iconButton}
                disabled={field.options.length <= 2}
                onClick={() => set({ options: field.options.filter((_, j) => j !== i) })}
                aria-label="Remove choice"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
          {field.options.length < 20 ? (
            <button
              type="button"
              onClick={() =>
                set({ options: [...field.options, `Option ${field.options.length + 1}`] })
              }
              className="flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline"
            >
              <Plus className="size-4" /> Add choice
            </button>
          ) : null}
        </div>
      ) : null}

      {field.type === 'yes_no' ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Ask for details when the answer is
          <Select
            className="h-9 w-auto py-1 text-sm"
            value={field.detailsWhen ?? 'never'}
            onChange={(e) =>
              set({
                detailsWhen: e.target.value === 'never' ? null : (e.target.value as 'yes' | 'no'),
              })
            }
          >
            <option value="yes">Yes</option>
            <option value="no">No</option>
            <option value="never">Never</option>
          </Select>
        </label>
      ) : null}

      {field.type === 'short_text' ? (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          Fill in from the booking
          <Select
            className="h-9 w-auto py-1 text-sm"
            value={field.prefill ?? 'none'}
            onChange={(e) =>
              set({
                prefill:
                  e.target.value === 'none' ? null : (e.target.value as FormField['prefill']),
              })
            }
          >
            <option value="none">Nothing</option>
            <option value="name">Client name</option>
            <option value="phone">Phone</option>
            <option value="email">Email</option>
          </Select>
        </label>
      ) : null}
    </li>
  );
};

/** Pick some items or all of them. */
const PickSome = ({
  label,
  allLabel,
  items,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  items: { id: string; name: string; group?: string | null }[];
  value: string[] | null;
  onChange: (next: string[] | null) => void;
}) => (
  <div className="flex flex-col gap-3">
    <Segmented
      label={label}
      value={value === null ? 'all' : 'some'}
      onChange={(v) => onChange(v === 'all' ? null : (value ?? []))}
      options={[
        { value: 'all', label: allLabel },
        { value: 'some', label: 'Choose' },
      ]}
    />
    {value !== null ? (
      <div className="grid max-h-72 gap-1.5 overflow-y-auto rounded-xl bg-canvas p-2 ring-1 ring-line sm:grid-cols-2">
        {items.map((item) => {
          const on = value.includes(item.id);
          return (
            <label
              key={item.id}
              className={clsx(
                'flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition',
                on ? 'bg-brand-soft font-semibold text-brand-ink' : 'text-ink hover:bg-surface',
              )}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() =>
                  onChange(on ? value.filter((v) => v !== item.id) : [...value, item.id])
                }
                className="size-4 accent-[var(--color-brand)]"
              />
              <span className="min-w-0 truncate">{item.name}</span>
              {item.group ? (
                <span className="ml-auto truncate text-xs font-normal text-ink-faint">
                  {item.group}
                </span>
              ) : null}
            </label>
          );
        })}
        {items.length === 0 ? (
          <p className="p-2 text-sm text-ink-faint">Nothing to choose yet.</p>
        ) : null}
      </div>
    ) : null}
  </div>
);

/** Write or change one form, with a live preview of what the client sees. */
export const FormEditorPage = () => {
  const { id = 'new' } = useParams();
  const isNew = id === 'new';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { api } = useSignedIn();
  const { branches, multi } = useBranches();
  const forms = useQuery({ queryKey: ['forms'], queryFn: api.forms, enabled: !isNew });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const saved = isNew ? undefined : forms.data?.find((f) => f.id === id);

  const [edited, setDraft] = useState<Draft | null>(isNew ? blankDraft() : null);
  // Until the first change, the form shows what is saved.
  const draft = edited ?? (saved ? draftOf(saved) : null);
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const [justSaved, setJustSaved] = useState(params.get('new') === '1' ? 'added' : '');
  const [previewAnswers, setPreviewAnswers] = useState<FormAnswers>({});
  const [previewName, setPreviewName] = useState('');
  const [previewSignature, setPreviewSignature] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const dirty = useMemo(() => {
    if (!draft) return false;
    if (!saved) return true;
    return (
      JSON.stringify({ ...draftOf(saved), resignOlderVersions: false }) !==
      JSON.stringify({ ...draft, resignOlderVersions: false })
    );
  }, [draft, saved]);
  const wordingChanged = Boolean(
    draft && saved && contentKey(draft) !== contentKey(draftOf(saved)),
  );

  const save = useMutation({
    mutationFn: async (values: Draft) => {
      const parsed = saveFormInputSchema.safeParse(values);
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Check the form');
      }
      return isNew ? api.createForm(parsed.data) : api.saveForm(id, parsed.data);
    },
    onSuccess: async (form) => {
      await queryClient.invalidateQueries({ queryKey: ['forms'] });
      setDraft(draftOf(form));
      setJustSaved(
        saved && form.version > saved.version ? `Published version ${form.version}` : 'Saved',
      );
      if (isNew) void navigate(`/forms/${form.id}`, { replace: true });
    },
  });
  const remove = useMutation({
    mutationFn: () => api.removeForm(id),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['forms'] });
      if (result.removed) void navigate('/forms');
      else {
        setDraft(null);
        setConfirmRemove(false);
        setJustSaved('Switched off. Signed copies stay on record.');
      }
    },
  });

  if (!isNew && forms.isPending) return <Skeleton className="h-[70dvh]" />;
  if (!isNew && !saved) {
    return (
      <Notice>
        This form was not found.{' '}
        <Link to="/forms" className="underline">
          Back to forms
        </Link>
      </Notice>
    );
  }
  if (!draft) return <Skeleton className="h-[70dvh]" />;

  const update = (patch: Partial<Draft>) => {
    setJustSaved('');
    setDraft({ ...draft, ...patch });
  };
  const setField = (i: number, next: FormField) =>
    update({ fields: draft.fields.map((f, j) => (j === i ? next : f)) });
  const move = (i: number, by: -1 | 1) => {
    const fields = [...draft.fields];
    const [item] = fields.splice(i, 1);
    if (item) fields.splice(i + by, 0, item);
    update({ fields });
  };

  const error =
    save.error instanceof ApiRequestError || save.error instanceof Error
      ? save.error.message
      : null;

  const preview = (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line bg-canvas px-5 py-4">
        <KindChip kind={draft.kind} size="sm" />
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{draft.title || 'Untitled form'}</p>
          <p className="text-xs text-ink-faint">What clients see on their phone</p>
        </div>
        <Badge tone="brand">Preview</Badge>
      </div>
      <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto p-5">
        <ClientFormView
          form={draft}
          answers={{
            ...prefilledAnswers(draft, {
              name: 'Sample Client',
              email: 'client@example.com',
              phone: '+44 7700 900123',
            }),
            ...previewAnswers,
          }}
          onAnswer={(fid, a) => setPreviewAnswers((prev) => ({ ...prev, [fid]: a }))}
          signerName={previewName}
          onSignerName={setPreviewName}
          signature={previewSignature}
          onSignature={setPreviewSignature}
        />
      </div>
    </Card>
  );

  return (
    <div>
      <Link
        to="/forms"
        className="mb-4 flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All forms
      </Link>
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <KindChip kind={draft.kind} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[1.75rem] leading-tight font-bold text-ink sm:text-[2rem]">
            {draft.title || (isNew ? 'New form' : 'Untitled form')}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            {saved ? (
              <>
                <span className="num">Version {saved.version}</span>
                <span aria-hidden>·</span>
                <span>{saved.submissions} signed</span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            {draft.active ? <Badge tone="good">Live</Badge> : <Badge>Off</Badge>}
          </p>
        </div>
        <div className="xl:hidden">
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'edit', label: 'Edit' },
              { value: 'preview', label: 'Preview' },
            ]}
          />
        </div>
      </header>

      {justSaved ? (
        <div className="mb-4">
          <Notice tone="good">
            <span className="flex items-center gap-2">
              <Check className="size-4" />
              {justSaved === 'added'
                ? 'Your copy of the template is ready. Change anything, then choose who it is for.'
                : justSaved}
            </span>
          </Notice>
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className={clsx('flex flex-col gap-5', view === 'preview' && 'hidden xl:flex')}>
          <Section title="About this form">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">Name</span>
              <Input
                value={draft.title}
                placeholder="For example: Laser hair removal consent"
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">Type</span>
              <div
                className="grid grid-cols-2 gap-2 lg:grid-cols-4"
                role="radiogroup"
                aria-label="Type"
              >
                {formKindSchema.options.map((kind: FormKind) => (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={draft.kind === kind}
                    onClick={() =>
                      update({
                        kind,
                        signature:
                          kind === 'preparation' || kind === 'aftercare' ? false : draft.signature,
                      })
                    }
                    className={clsx(
                      'flex items-center gap-2.5 rounded-xl p-2.5 text-left ring-1 transition',
                      draft.kind === kind
                        ? 'bg-brand-soft ring-2 ring-brand'
                        : 'bg-surface ring-line hover:ring-ink-faint',
                    )}
                  >
                    <KindChip kind={kind} size="sm" />
                    <span className="text-sm font-semibold text-ink">{kindStyle[kind].label}</span>
                  </button>
                ))}
              </div>
              <p className="text-sm text-ink-faint">{kindStyle[draft.kind].hint}</p>
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">
                {draft.kind === 'consent'
                  ? 'Consent text and disclaimer'
                  : draft.kind === 'medical'
                    ? 'Introduction'
                    : 'Instructions'}
              </span>
              <Textarea
                rows={10}
                value={draft.intro}
                placeholder="What the client reads before the questions."
                onChange={(e) => update({ intro: e.target.value })}
              />
              <span className="text-sm text-ink-faint">
                Lines in CAPITALS show as headings. Start a line with "- " for a bullet point.
              </span>
            </label>
            <Switch
              checked={draft.signature}
              onChange={(signature) => update({ signature })}
              label="Ask for a signature"
              hint="Clients sign with a finger or mouse. We keep the time, device and a fingerprint of the signed copy."
            />
          </Section>

          <Section
            title="Questions"
            hint="Leave it empty for something clients only read, like aftercare advice."
          >
            {draft.fields.length ? (
              <ol className="flex flex-col gap-3">
                {draft.fields.map((field, i) => (
                  <FieldCard
                    key={field.id}
                    field={field}
                    index={i}
                    count={draft.fields.length}
                    onChange={(next) => setField(i, next)}
                    onMove={(by) => move(i, by)}
                    onCopy={() => {
                      const fields = [...draft.fields];
                      fields.splice(i + 1, 0, { ...field, id: newFieldId() });
                      update({ fields });
                    }}
                    onRemove={() => update({ fields: draft.fields.filter((_, j) => j !== i) })}
                  />
                ))}
              </ol>
            ) : (
              <p className="rounded-xl bg-canvas p-4 text-sm text-ink-muted ring-1 ring-line">
                No questions yet.
              </p>
            )}
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink">
                <ListPlus className="size-4" /> Add
              </p>
              <div className="flex flex-wrap gap-2">
                {formFieldTypeSchema.options.map((t) => (
                  <button
                    key={t}
                    type="button"
                    disabled={draft.fields.length >= 80}
                    onClick={() => update({ fields: [...draft.fields, newField(t)] })}
                    className="rounded-full bg-surface px-3 py-1.5 text-sm font-semibold text-ink ring-1 ring-line transition hover:bg-brand hover:text-on-brand hover:ring-brand"
                  >
                    {formFieldTypeLabel[t]}
                  </button>
                ))}
              </div>
            </div>
          </Section>

          <Section
            title="Who fills it in"
            hint="Clients are asked for this form when they book these."
          >
            <PickSome
              label="Treatments"
              allLabel="Every treatment"
              items={(services.data ?? []).map((s) => ({
                id: s.id,
                name: s.name,
                group: s.category,
              }))}
              value={draft.audience.serviceIds}
              onChange={(serviceIds) => update({ audience: { ...draft.audience, serviceIds } })}
            />
            {multi ? (
              <PickSome
                label="Branches"
                allLabel="Every branch"
                items={branches.map((b) => ({ id: b.id, name: b.name }))}
                value={draft.audience.branchIds}
                onChange={(branchIds) => update({ audience: { ...draft.audience, branchIds } })}
              />
            ) : null}
            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-ink">How often</span>
              <Segmented
                label="How often"
                value={draft.validForDays === null ? 'visit' : 'period'}
                onChange={(v) => update({ validForDays: v === 'visit' ? null : 365 })}
                options={[
                  { value: 'visit', label: 'Every visit' },
                  { value: 'period', label: 'Once, then renew' },
                ]}
              />
              {draft.validForDays !== null ? (
                <label className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                  A signed copy lasts
                  <Input
                    type="number"
                    min={1}
                    max={3650}
                    className="h-9 w-24 py-1"
                    value={draft.validForDays}
                    onChange={(e) =>
                      update({
                        validForDays: Math.max(1, Math.min(3650, Number(e.target.value) || 1)),
                      })
                    }
                  />
                  days
                </label>
              ) : (
                <p className="text-sm text-ink-faint">
                  Treatments booked back to back count as one visit.
                </p>
              )}
            </div>
            <Switch
              checked={draft.active}
              onChange={(active) => update({ active })}
              label="Live"
              hint="Off: new bookings are not asked for this form. Signed copies stay on record."
            />
          </Section>
        </div>

        <aside className={clsx('xl:sticky xl:top-6', view === 'edit' && 'hidden xl:block')}>
          <p className="mb-2 hidden items-center gap-1.5 text-sm font-semibold text-ink-muted xl:flex">
            <Eye className="size-4" /> Live preview
          </p>
          {preview}
        </aside>
      </div>

      <div className="sticky bottom-3 z-30 mt-6 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-pop)]">
        <div className="flex flex-wrap items-center gap-3">
          {error ? (
            <p role="alert" className="text-sm font-medium text-bad">
              {error}
            </p>
          ) : wordingChanged && saved && saved.submissions > 0 ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={draft.resignOlderVersions}
                onChange={(e) => setDraft({ ...draft, resignOlderVersions: e.target.checked })}
                className="size-4 accent-[var(--color-brand)]"
              />
              Ask clients who signed an older version to sign again
            </label>
          ) : (
            <p className="text-sm text-ink-faint">
              {dirty
                ? wordingChanged
                  ? `Saving publishes version ${(saved?.version ?? 0) + 1}. Signed copies keep the wording they had.`
                  : 'You have unsaved changes.'
                : 'All changes saved.'}
            </p>
          )}
          <div className="ml-auto flex items-center gap-2">
            {!isNew ? (
              confirmRemove ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                    Keep
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={remove.isPending}
                    onClick={() => remove.mutate()}
                  >
                    {saved && saved.submissions > 0 ? 'Switch off' : 'Delete form'}
                  </Button>
                </>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 className="size-4" />}
                  onClick={() => setConfirmRemove(true)}
                >
                  {saved && saved.submissions > 0 ? 'Switch off' : 'Delete'}
                </Button>
              )
            ) : null}
            <Button
              icon={<Save className="size-4" />}
              loading={save.isPending}
              disabled={!dirty}
              onClick={() => save.mutate(draft)}
            >
              {isNew ? 'Save form' : wordingChanged ? 'Publish changes' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
