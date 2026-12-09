import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronRight,
  ClipboardList,
  FileSignature,
  HeartPulse,
  Lock,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  checkFormAnswers,
  formKindLabel,
  type BookingForms,
  type ClientBooking,
  type ClientForm,
  type FormAnswers,
  type FormKind,
} from '@platform/contracts';
import { ApiRequestError, formatDay } from '@platform/sdk';
import { Button, ClientFormView, Dialog, Notice, Skeleton, prefilledAnswers } from '@platform/ui';
import { useTenant } from '../../app/tenant-context';

const kindIcon: Record<FormKind, { icon: LucideIcon; chip: string }> = {
  consent: { icon: FileSignature, chip: 'bg-brand text-on-brand' },
  medical: { icon: HeartPulse, chip: 'bg-brand-accent text-on-accent' },
  preparation: { icon: ClipboardList, chip: 'bg-accent-soft text-ink' },
  aftercare: { icon: Sparkles, chip: 'bg-brand-soft text-brand-ink' },
};

/** One form opened in a sheet: read, answer, sign, send. */
const FormSheet = ({
  booking,
  form,
  prefill,
  open,
  onClose,
  onSent,
}: {
  booking: ClientBooking;
  form: ClientForm;
  prefill: BookingForms['prefill'];
  open: boolean;
  onClose: () => void;
  onSent: (next: BookingForms) => void;
}) => {
  const { api, tenant } = useTenant();
  const [answers, setAnswers] = useState<FormAnswers>(() => prefilledAnswers(form, prefill));
  const [signerName, setSignerName] = useState(prefill.name);
  const [signature, setSignature] = useState<string | null>(null);
  const [problems, setProblems] = useState<Record<string, string>>({});
  const top = useRef<HTMLDivElement>(null);
  const done = form.status === 'done';

  const send = useMutation({
    mutationFn: () =>
      api.submitForm(booking.id, form.templateId, {
        key: booking.linkKey,
        versionId: form.versionId,
        answers,
        signerName: signerName.trim(),
        signature: form.signature ? signature : null,
      }),
    onSuccess: onSent,
  });

  const submit = () => {
    const found: Record<string, string> = checkFormAnswers(form.fields, answers);
    if (signerName.trim().length < 2) found.signerName = 'Type your full name';
    if (form.signature && !signature) found.signature = 'Please sign in the box';
    setProblems(found);
    if (Object.keys(found).length) {
      // Bring the first problem into view once it has rendered.
      requestAnimationFrame(() =>
        top.current
          ?.querySelector('[role="alert"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
      return;
    }
    send.mutate();
  };

  return (
    <Dialog open={open} title={form.title} onClose={onClose}>
      <div data-sheet={form.templateId} className="flex flex-col gap-5" ref={top}>
        <p className="-mt-1 text-sm text-ink-muted">
          {done
            ? `You completed this on ${formatDay(form.submittedAt ?? '', tenant.timezone, tenant.country)}. Thank you.`
            : form.needsAnswer
              ? 'Please read everything below and answer each question honestly.'
              : `From ${tenant.name}, for your visit.`}
        </p>
        {done ? (
          <Notice tone="good">
            <span className="flex items-center gap-2">
              <Check className="size-4" />
              {form.validUntil
                ? `Done. This stays valid until ${formatDay(form.validUntil, tenant.timezone, tenant.country)}.`
                : 'Done. Your signed copy is with the clinic.'}
            </span>
          </Notice>
        ) : null}
        <ClientFormView
          form={
            done
              ? {
                  ...form,
                  fields: form.fields.filter((f) => f.type === 'heading' || f.type === 'paragraph'),
                  signature: false,
                }
              : form
          }
          answers={answers}
          onAnswer={(id, a) => {
            setAnswers((prev) => ({ ...prev, [id]: a }));
            if (problems[id]) setProblems(({ [id]: _gone, ...rest }) => rest);
          }}
          problems={problems}
          signerName={signerName}
          onSignerName={setSignerName}
          signature={signature}
          onSignature={(png) => {
            setSignature(png);
            if (png && problems.signature) setProblems(({ signature: _gone, ...rest }) => rest);
          }}
          disabled={send.isPending}
        />
        {send.error instanceof ApiRequestError ? <Notice>{send.error.message}</Notice> : null}
        {Object.keys(problems).length ? (
          <Notice>Please check the highlighted answers.</Notice>
        ) : null}
        <div className="sticky bottom-0 -mx-6 -mb-6 flex items-center gap-3 border-t border-line bg-surface px-6 py-4">
          <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-ink-faint">
            <Lock className="size-3.5 shrink-0" /> Private. Only the clinical team can read it.
          </p>
          {done ||
          (!form.fields.some((f) => f.type !== 'heading' && f.type !== 'paragraph') &&
            !form.signature) ? (
            <Button onClick={onClose}>Close</Button>
          ) : (
            <Button loading={send.isPending} onClick={submit}>
              {form.signature ? 'Sign and send' : 'Send'}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
};

/**
 * The forms a booking needs: consent, medical history, how to prepare and aftercare. Clients
 * fill them in from their private link, before the visit.
 */
export const BookingFormsSection = ({ booking }: { booking: ClientBooking }) => {
  const { api } = useTenant();
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<string | null>(null);
  const [thanks, setThanks] = useState<string | null>(null);
  const section = useRef<HTMLElement>(null);
  const query = useQuery({
    queryKey: ['booking-forms', booking.id],
    queryFn: () => api.bookingForms(booking.id, booking.linkKey),
  });

  // Links in messages end with #forms: bring the forms into view.
  useEffect(() => {
    if (query.data && window.location.hash === '#forms') {
      section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [query.data]);

  if (query.isPending) return <Skeleton className="mt-4 h-40" />;
  const data = query.data;
  if (!data || data.forms.length === 0) return null;
  const todo = data.forms.filter((f) => f.status === 'todo');
  const current = data.forms.find((f) => f.templateId === opened) ?? null;

  return (
    <section ref={section} id="forms" className="mt-6 scroll-mt-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">Forms</h2>
          <p className="text-sm text-ink-muted">
            {todo.length
              ? `${todo.length} to complete before your visit. It takes a few minutes.`
              : 'All done. Thank you!'}
          </p>
        </div>
        {data.forms.some((f) => f.needsAnswer) ? (
          <span className="num rounded-full bg-surface px-3 py-1 text-sm font-bold text-ink ring-1 ring-line">
            {data.forms.filter((f) => f.status === 'done').length}/
            {data.forms.filter((f) => f.needsAnswer).length}
          </span>
        ) : null}
      </div>
      {thanks ? (
        <div className="mb-3">
          <Notice tone="good">
            <span className="flex items-center gap-2">
              <Check className="size-4" /> {thanks}
            </span>
          </Notice>
        </div>
      ) : null}
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-[var(--radius-card)] bg-surface ring-1 ring-line">
        {data.forms.map((form) => {
          const { icon: Icon, chip } = kindIcon[form.kind];
          return (
            <li key={form.templateId}>
              <button
                type="button"
                onClick={() => setOpened(form.templateId)}
                className="flex w-full items-center gap-4 px-4 py-4 text-left transition hover:bg-canvas sm:px-5"
              >
                <span className={clsx('grid size-11 shrink-0 place-items-center rounded-xl', chip)}>
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block font-semibold leading-snug text-ink">
                    {form.title}
                  </span>
                  <span className="block truncate text-sm text-ink-muted">
                    {formKindLabel[form.kind]}
                  </span>
                </span>
                {form.status === 'todo' ? (
                  data.open ? (
                    <span className="shrink-0 rounded-full bg-bad px-3 py-1.5 text-xs font-bold text-white">
                      Complete now
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-surface-muted px-3 py-1.5 text-xs font-bold text-ink-muted">
                      Closed
                    </span>
                  )
                ) : form.status === 'done' ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-good px-3 py-1.5 text-xs font-bold text-white">
                    <Check className="size-3.5" strokeWidth={3} /> Done
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-surface-muted px-3 py-1.5 text-xs font-bold text-ink">
                    Read
                  </span>
                )}
                <ChevronRight className="size-5 shrink-0 text-ink-faint" />
              </button>
            </li>
          );
        })}
      </ul>
      {current ? (
        <FormSheet
          key={`${current.templateId}-${current.versionId}-${current.status}`}
          booking={booking}
          form={data.open ? current : { ...current, needsAnswer: false }}
          prefill={data.prefill}
          open
          onClose={() => setOpened(null)}
          onSent={(next) => {
            queryClient.setQueryData(['booking-forms', booking.id], next);
            void queryClient.invalidateQueries({ queryKey: ['my-booking', booking.id] });
            setOpened(null);
            setThanks(`${current.title} sent. Thank you!`);
          }}
        />
      ) : null}
    </section>
  );
};
