import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, FileUp, Trash2 } from 'lucide-react';
import type { Prescription, PrescriptionDesign } from '@platform/contracts';
import { ApiRequestError, formatDay } from '@platform/sdk';
import { Button, Dialog, Field, Input, Notice, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { useDesign, usePrintPrescription } from './use-print';

const sample: Prescription = {
  id: '00000000000000000000000000',
  appointmentId: null,
  branchId: null,
  items: [
    {
      medicine: 'Hydrocortisone 1% cream',
      dose: 'Thin layer',
      frequency: 'Twice a day',
      duration: '5 days',
      notes: 'Apply on the treated area only.',
    },
    {
      medicine: 'Sunscreen SPF 50',
      dose: 'Generous amount',
      frequency: 'Every 3 hours outdoors',
      duration: '4 weeks',
      notes: '',
    },
  ],
  advice: 'Avoid direct sun and make-up for 48 hours. Keep the skin moisturised.',
  followUpOn: null,
  prescriberName: 'Dr. Sample Doctor',
  prescriberTitle: 'Dermatologist',
  createdAt: new Date().toISOString(),
};

const Form = ({ design, onClose }: { design: PrescriptionDesign; onClose: () => void }) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const print = usePrintPrescription();
  const file = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState({
    marginTopMm: design.marginTopMm,
    marginBottomMm: design.marginBottomMm,
    marginSideMm: design.marginSideMm,
    doctorLine: design.doctorLine ?? '',
    footer: design.footer ?? '',
  });
  const input = {
    ...values,
    doctorLine: values.doctorLine.trim() || null,
    footer: values.footer.trim() || null,
  };
  const set = (key: keyof typeof values, value: string | number) =>
    setValues((v) => ({ ...v, [key]: value }));

  const done = (next: PrescriptionDesign) => queryClient.setQueryData(['rx-design'], next);
  const save = useMutation({
    mutationFn: () => api.savePrescriptionDesign(input),
    onSuccess: (next) => {
      done(next);
      onClose();
    },
  });
  const upload = useMutation({ mutationFn: api.uploadLetterhead, onSuccess: done });
  const remove = useMutation({ mutationFn: api.removeLetterhead, onSuccess: done });
  const error = [save.error, upload.error, remove.error].find(Boolean);
  const current = (upload.data ?? remove.data ?? design).letterhead;

  const number = (key: 'marginTopMm' | 'marginBottomMm' | 'marginSideMm', label: string) => (
    <Field label={label}>
      {(props) => (
        <Input
          {...props}
          type="number"
          min={key === 'marginSideMm' ? 5 : 0}
          max={key === 'marginSideMm' ? 60 : 150}
          value={values[key]}
          onChange={(e) => set(key, Number(e.target.value))}
        />
      )}
    </Field>
  );

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      {error ? (
        <Notice>
          {error instanceof ApiRequestError ? error.message : 'Something went wrong.'}
        </Notice>
      ) : null}
      <div className="rounded-2xl bg-canvas p-4 ring-1 ring-line">
        <p className="font-semibold text-ink">Your letterhead</p>
        <p className="mt-1 text-sm text-ink-muted">
          Upload your printed pad as a PDF (first page is used) or a photo or scan of the page.
          Prescriptions are written inside the margins below, so your logo and footer stay clear.
          Without one, a clean built-in design with your name and brand colour is used.
        </p>
        <input
          ref={file}
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (chosen) upload.mutate(chosen);
            e.target.value = '';
          }}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {current ? (
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-brand-ink">
              {current.name}, added{' '}
              {formatDay(current.uploadedAt, business.timezone, business.country)}
            </span>
          ) : (
            <span className="flex-1 text-sm text-ink-faint">Using the built-in design</span>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={upload.isPending}
            icon={<FileUp className="size-4" />}
            onClick={() => file.current?.click()}
          >
            {current ? 'Replace' : 'Upload letterhead'}
          </Button>
          {current ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              loading={remove.isPending}
              icon={<Trash2 className="size-4" />}
              onClick={() => remove.mutate()}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">Space to leave clear (mm)</p>
        <div className="grid grid-cols-3 gap-3">
          {number('marginTopMm', 'Top')}
          {number('marginBottomMm', 'Bottom')}
          {number('marginSideMm', 'Sides')}
        </div>
      </div>
      <Field label="Line under the doctor's name" hint="E.g. a registration number.">
        {(props) => (
          <Input
            {...props}
            maxLength={120}
            value={values.doctorLine}
            onChange={(e) => set('doctorLine', e.target.value)}
          />
        )}
      </Field>
      <Field label="Footer" hint="Optional, printed at the bottom.">
        {(props) => (
          <Input
            {...props}
            maxLength={240}
            value={values.footer}
            onChange={(e) => set('footer', e.target.value)}
          />
        )}
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          icon={<Eye className="size-4" />}
          onClick={() =>
            void print({ name: 'Sample Patient', phone: '+92 300 0000000' }, sample, {
              design: { ...design, ...input, letterhead: current },
            }).catch(() => undefined)
          }
        >
          Preview
        </Button>
        <Button type="submit" loading={save.isPending}>
          Save design
        </Button>
      </div>
    </form>
  );
};

/** Where the clinic chooses how printed prescriptions look. */
export const DesignDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const design = useDesign();
  return (
    <Dialog open={open} onClose={onClose} title="Prescription design">
      {design.data ? (
        <Form key={String(open)} design={design.data} onClose={onClose} />
      ) : (
        <Skeleton className="h-64" />
      )}
    </Dialog>
  );
};
