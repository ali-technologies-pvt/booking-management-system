import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  FilePlus2,
  Layers,
  PenLine,
  Plus,
  ShieldCheck,
  Signature,
  Users,
} from 'lucide-react';
import { formKindSchema, type FormStarter, type FormTemplate } from '@platform/contracts';
import { ApiRequestError, formatDay } from '@platform/sdk';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Notice,
  PageHeader,
  Skeleton,
} from '@platform/ui';
import { useBranches } from '../../app/branches';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { KindChip, kindStyle } from './form-kinds';

export const audienceText = (
  form: Pick<FormTemplate, 'audience'>,
  serviceName: (id: string) => string | undefined,
  branchName: (id: string) => string | null,
  multiBranch: boolean,
) => {
  const { serviceIds, branchIds } = form.audience;
  const treatments =
    serviceIds === null
      ? 'Every treatment'
      : serviceIds.length === 1
        ? (serviceName(serviceIds[0] ?? '') ?? '1 treatment')
        : `${serviceIds.length} treatments`;
  if (!multiBranch) return treatments;
  const where =
    branchIds === null
      ? 'every branch'
      : branchIds.length === 1
        ? (branchName(branchIds[0] ?? '') ?? '1 branch')
        : `${branchIds.length} branches`;
  return `${treatments}, ${where}`;
};

export const timingText = (validForDays: number | null) =>
  validForDays === null
    ? 'Every visit'
    : validForDays % 365 === 0
      ? `Once every ${validForDays / 365 === 1 ? 'year' : `${validForDays / 365} years`}`
      : `Once every ${validForDays} days`;

/** Our ready-made forms, plus a blank page. Picking one makes the business's own copy. */
const StarterGallery = ({ onDone }: { onDone?: () => void }) => {
  const { api } = useSignedIn();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const starters = useQuery({
    queryKey: ['form-starters'],
    queryFn: api.formStarters,
    staleTime: Infinity,
  });
  const create = useMutation({
    mutationFn: (starter: string) => api.createForm({ starter }),
    onSuccess: async (form) => {
      await queryClient.invalidateQueries({ queryKey: ['forms'] });
      onDone?.();
      void navigate(`/forms/${form.id}?new=1`);
    },
  });

  return (
    <div className="flex flex-col gap-3">
      {create.error instanceof ApiRequestError ? <Notice>{create.error.message}</Notice> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {(starters.data ?? []).map((s: FormStarter) => (
          <button
            key={s.key}
            type="button"
            disabled={create.isPending}
            onClick={() => create.mutate(s.key)}
            className="group flex items-start gap-4 rounded-[var(--radius-card)] bg-surface p-4 text-left ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-brand disabled:opacity-60"
          >
            <KindChip kind={s.content.kind} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="font-semibold text-ink">{s.content.title}</span>
              </span>
              <span className="mt-0.5 block text-sm text-ink-muted">{s.description}</span>
              <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium text-ink-faint">
                <span>{s.content.fields.filter((f) => f.type !== 'heading').length} questions</span>
                <span>{timingText(s.validForDays)}</span>
                {s.content.signature ? <span>Signature</span> : null}
              </span>
            </span>
            <span className="self-center text-sm font-semibold text-brand-ink opacity-0 transition group-hover:opacity-100">
              {create.isPending && create.variables === s.key ? 'Adding' : 'Use'}
            </span>
          </button>
        ))}
        {starters.isPending ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />) : null}
        <Link
          to="/forms/new"
          onClick={onDone}
          className="flex items-center gap-4 rounded-[var(--radius-card)] border-2 border-dashed border-line p-4 text-left transition hover:border-brand"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface-muted text-ink-muted">
            <FilePlus2 className="size-5" />
          </span>
          <span>
            <span className="block font-semibold text-ink">Blank form</span>
            <span className="block text-sm text-ink-muted">Write your own from scratch.</span>
          </span>
        </Link>
      </div>
      <p className="text-xs text-ink-faint">
        Templates are a starting point. Please have the wording checked for your treatments and
        country before clients sign.
      </p>
    </div>
  );
};

/** All of the business's client forms, and where to start a new one. */
export const FormsPage = () => {
  const { api } = useSignedIn();
  const { multi, nameOf } = useBranches();
  const business = useBusiness();
  const formDay = (iso: string) => formatDay(iso, business.timezone, business.country);
  const [adding, setAdding] = useState(false);
  const forms = useQuery({ queryKey: ['forms'], queryFn: api.forms });
  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const serviceName = (id: string) => services.data?.find((s) => s.id === id)?.name;
  const list = forms.data ?? [];
  const active = list.filter((f) => f.active);
  const signed = list.reduce((sum, f) => sum + f.submissions, 0);

  return (
    <>
      <PageHeader
        title="Client forms"
        subtitle="Consent, medical history, preparation and aftercare. You write them; clients sign from their booking link."
        actions={
          list.length ? (
            <Button icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
              New form
            </Button>
          ) : undefined
        }
      />

      <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {formKindSchema.options.map((kind) => {
          const count = active.filter((f) => f.kind === kind).length;
          return (
            <Card key={kind} className="flex items-center gap-3 p-4">
              <KindChip kind={kind} />
              <div className="min-w-0">
                <p className="num font-display text-2xl leading-none font-bold text-ink">{count}</p>
                <p className="mt-1 truncate text-sm text-ink-muted">{kindStyle[kind].label} live</p>
              </div>
            </Card>
          );
        })}
      </section>

      {forms.isPending ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card className="p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-start gap-4">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand text-on-brand">
              <Signature className="size-7" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-xl font-semibold text-ink">Add your first form</h2>
              <p className="mt-1 max-w-2xl text-ink-muted">
                Pick a template and change anything you like, or start blank. Clients get a link in
                their booking confirmation, fill it in on their phone and sign with a finger. Signed
                copies go straight into the patient record.
              </p>
            </div>
          </div>
          <StarterGallery />
        </Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-muted">
            <span className="flex items-center gap-1.5">
              <Layers className="size-4" /> {list.length} forms, {active.length} live
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-4" /> {signed} signed copies on record
            </span>
          </div>
          <ul className="grid gap-3 lg:grid-cols-2">
            {list.map((form) => (
              <li key={form.id}>
                <Link
                  to={`/forms/${form.id}`}
                  className="group flex h-full items-start gap-4 rounded-[var(--radius-card)] bg-surface p-5 ring-1 ring-line transition hover:ring-brand"
                >
                  <KindChip kind={form.kind} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-semibold text-ink">{form.title}</h3>
                      {form.active ? (
                        <Badge tone="good">Live</Badge>
                      ) : (
                        <Badge tone="neutral">Off</Badge>
                      )}
                      <span className="num rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-bold text-ink-muted">
                        v{form.version}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">
                      {audienceText(form, serviceName, nameOf, multi)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-ink-faint">
                      <span>{timingText(form.validForDays)}</span>
                      <span className="flex items-center gap-1">
                        <PenLine className="size-3.5" />
                        {form.signature ? 'Signature' : 'No signature'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="size-3.5" /> {form.submissions} signed
                      </span>
                      <span>Changed {formDay(form.updatedAt)}</span>
                    </div>
                  </div>
                  <ChevronRight className="mt-3 size-5 shrink-0 text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-brand" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {!forms.isPending && list.length > 0 && active.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No form is live"
            body="Clients are not asked for any form until you switch one on."
          />
        </div>
      ) : null}

      <Dialog open={adding} title="New form" onClose={() => setAdding(false)}>
        <StarterGallery onDone={() => setAdding(false)} />
      </Dialog>
    </>
  );
};
