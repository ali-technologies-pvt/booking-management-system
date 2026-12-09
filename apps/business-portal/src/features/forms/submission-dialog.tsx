import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Download, Fingerprint, ShieldCheck } from 'lucide-react';
import {
  answerText,
  displayOnlyFieldTypes,
  formKindLabel,
  type FormSubmission,
} from '@platform/contracts';
import { ApiRequestError, formatDay, formatTime } from '@platform/sdk';
import { Badge, Button, Dialog, FormIntro, Notice, Skeleton, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { openPdf } from '../patients/prescription-pdf';
import { buildFormPdf } from './form-pdf';
import { KindChip } from './form-kinds';

/** Exports a signed form as a PDF and notes the export in the audit log. */
export const useFormPdf = () => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const when = (iso: string) =>
    `${formatDay(iso, business.timezone, business.country)}, ${formatTime(iso, business.timezone, business.country)}`;
  return async (form: FormSubmission) => {
    const popup = window.open('', '_blank');
    popup?.document.write(
      '<title>Preparing form</title><p style="font:16px system-ui;padding:24px">Preparing the signed form...</p>',
    );
    try {
      const settings = await queryClient.fetchQuery({
        queryKey: ['settings'],
        queryFn: api.settings,
        staleTime: 60_000,
      });
      const bytes = await buildFormPdf({
        clinic: {
          name: business.name,
          address: settings.business.address,
          phone: settings.business.phone,
          email: settings.business.email,
        },
        brandColor: business.branding.primaryColor,
        form,
        signedLabel: when(form.submittedAt),
        visitLabel: form.visit
          ? `${form.visit.serviceName} with ${form.visit.staffName}, ${when(form.visit.startsAt)}`
          : null,
        voidedLabel: form.voided
          ? `${when(form.voided.at)} by ${form.voided.by}: ${form.voided.reason}`
          : null,
      });
      await api.formExported(form.id).catch(() => undefined);
      openPdf(bytes, popup);
    } catch (error) {
      popup?.close();
      throw error;
    }
  };
};

/** A signed form in full: wording, answers, signature and proof. Opening it is audited. */
export const SubmissionDialog = ({
  id,
  clientId,
  onClose,
}: {
  id: string | null;
  clientId: string;
  onClose: () => void;
}) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const exportPdf = useFormPdf();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [exporting, setExporting] = useState(false);
  const query = useQuery({
    queryKey: ['form-submission', id],
    queryFn: () => api.formSubmission(id ?? ''),
    enabled: id !== null,
  });
  const voidIt = useMutation({
    mutationFn: () => api.voidFormSubmission(id ?? '', reason),
    onSuccess: async (next) => {
      queryClient.setQueryData(['form-submission', id], next);
      setVoiding(false);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['patient-forms', clientId] });
    },
  });
  const when = (iso: string) =>
    `${formatDay(iso, business.timezone, business.country)}, ${formatTime(iso, business.timezone, business.country)}`;
  const form = query.data;

  return (
    <Dialog open={id !== null} title={form?.title ?? 'Signed form'} onClose={onClose}>
      {!form ? (
        <Skeleton className="h-72" />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex items-start gap-3">
            <KindChip kind={form.kind} />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-ink">
                {formKindLabel[form.kind]}, version {form.version}
              </p>
              <p className="text-ink-muted">
                {form.signed ? 'Signed' : 'Sent'} by {form.signerName}, {when(form.submittedAt)}
              </p>
              {form.visit ? (
                <p className="text-ink-faint">
                  For {form.visit.serviceName} with {form.visit.staffName},{' '}
                  {formatDay(form.visit.startsAt, business.timezone, business.country)}
                </p>
              ) : null}
            </div>
            {form.voided ? (
              <Badge tone="bad">Voided</Badge>
            ) : form.current ? (
              <Badge tone="good">Valid</Badge>
            ) : (
              <Badge tone="warn">Older version</Badge>
            )}
          </div>

          {(() => {
            const flagged = form.content.fields.filter(
              (f) =>
                f.type === 'yes_no' &&
                f.detailsWhen !== null &&
                form.answers[f.id]?.value === f.detailsWhen,
            );
            return flagged.length && !form.voided ? (
              <div className="rounded-2xl bg-warn-soft p-4">
                <p className="text-sm font-bold text-ink">
                  {flagged.length === 1
                    ? '1 answer to review'
                    : `${flagged.length} answers to review`}
                </p>
                <ul className="mt-1.5 flex flex-col gap-1 text-sm text-ink">
                  {flagged.map((f) => (
                    <li key={f.id}>
                      <span className="font-semibold">{f.label}</span>{' '}
                      {form.answers[f.id]?.details ? `: ${form.answers[f.id]?.details}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null;
          })()}

          {form.voided ? (
            <Notice>
              Voided by {form.voided.by} on {when(form.voided.at)}: {form.voided.reason}
            </Notice>
          ) : null}

          {form.content.intro.trim() ? (
            <details className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
              <summary className="cursor-pointer text-sm font-semibold text-ink">
                Wording the client read
              </summary>
              <FormIntro text={form.content.intro} foldAfter={100_000} className="mt-3" />
            </details>
          ) : null}

          <dl className="flex flex-col divide-y divide-line rounded-2xl ring-1 ring-line">
            {form.content.fields.map((field) => {
              if (field.type === 'heading')
                return (
                  <p
                    key={field.id}
                    className="bg-canvas px-4 py-2 text-xs font-bold tracking-[0.12em] text-ink-faint uppercase"
                  >
                    {field.label}
                  </p>
                );
              if (displayOnlyFieldTypes.includes(field.type)) return null;
              const answer = form.answers[field.id];
              const flagged =
                field.type === 'yes_no' &&
                field.detailsWhen !== null &&
                answer?.value === field.detailsWhen;
              return (
                <div key={field.id} className="px-4 py-3">
                  <dt className="text-sm text-ink-muted">{field.label}</dt>
                  <dd className={`mt-0.5 font-semibold ${flagged ? 'text-bad' : 'text-ink'}`}>
                    {answerText(field, answer)}
                  </dd>
                  {answer?.details ? (
                    <dd className="mt-1 rounded-lg bg-warn-soft px-3 py-2 text-sm text-ink">
                      {answer.details}
                    </dd>
                  ) : null}
                </div>
              );
            })}
          </dl>

          {form.signature ? (
            <div>
              <p className="mb-2 text-sm font-semibold text-ink">Signature</p>
              <div className="rounded-2xl bg-white p-3 ring-1 ring-line">
                <img
                  src={form.signature}
                  alt={`Signature of ${form.signerName}`}
                  className="mx-auto max-h-32"
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5 rounded-2xl bg-canvas p-4 text-xs text-ink-muted ring-1 ring-line">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <ShieldCheck className="size-4 text-good" /> Proof of signing
            </p>
            <p>
              {form.via === 'client' ? 'From the client’s private booking link' : 'In the clinic'}
              {form.evidence.ip ? `, from ${form.evidence.ip}` : ''}
            </p>
            {form.evidence.userAgent ? <p className="truncate">{form.evidence.userAgent}</p> : null}
            <p className="flex items-center gap-1.5 font-mono break-all">
              <Fingerprint className="size-3.5 shrink-0" />
              {form.evidence.fingerprint}
            </p>
          </div>

          {voiding ? (
            <div className="flex flex-col gap-2 rounded-2xl p-4 ring-1 ring-bad/40">
              <label className="text-sm font-semibold text-ink" htmlFor="void-reason">
                Why is this form no longer valid?
              </label>
              <Textarea
                id="void-reason"
                rows={2}
                value={reason}
                placeholder="For example: signed for the wrong treatment"
                onChange={(e) => setReason(e.target.value)}
              />
              {voidIt.error instanceof ApiRequestError ? (
                <Notice>{voidIt.error.message}</Notice>
              ) : null}
              <p className="text-xs text-ink-faint">
                The form stays in the record with your name and reason. The client is asked to fill
                it in again.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setVoiding(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={reason.trim().length < 3}
                  loading={voidIt.isPending}
                  onClick={() => voidIt.mutate()}
                >
                  Void form
                </Button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2">
            {!form.voided && !voiding ? (
              <Button
                variant="ghost"
                icon={<Ban className="size-4" />}
                onClick={() => setVoiding(true)}
              >
                Void
              </Button>
            ) : null}
            <Button
              icon={<Download className="size-4" />}
              loading={exporting}
              onClick={() => {
                setExporting(true);
                void exportPdf(form).finally(() => setExporting(false));
              }}
            >
              Download PDF
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
};
