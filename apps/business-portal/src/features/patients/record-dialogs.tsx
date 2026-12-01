import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ImagePlus, Plus, Printer, Trash2 } from 'lucide-react';
import type { Appointment, PrescriptionItem } from '@platform/contracts';
import { ApiRequestError, formatDay, todayIn } from '@platform/sdk';
import { Button, Dialog, Field, Input, Notice, Select, Textarea } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { usePrintPrescription } from './use-print';

/** Lets a note, photo or prescription be tied to one of the patient's visits. */
const VisitSelect = ({
  visits,
  value,
  onChange,
}: {
  visits: Appointment[];
  value: string;
  onChange: (id: string) => void;
}) => {
  const business = useBusiness();
  if (visits.length === 0) return null;
  return (
    <Field label="For which visit?" hint="Optional. Links this to a visit in the history.">
      {(props) => (
        <Select {...props} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Not linked to a visit</option>
          {visits.slice(0, 15).map((a) => (
            <option key={a.id} value={a.id}>
              {formatDay(a.startsAt, business.timezone, business.country)}, {a.service.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
};

const errorText = (error: unknown) =>
  error instanceof ApiRequestError ? error.message : error ? 'Something went wrong.' : null;

export const NoteDialog = ({
  clientId,
  visits,
  open,
  onClose,
}: {
  clientId: string;
  visits: Appointment[];
  open: boolean;
  onClose: () => void;
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [visit, setVisit] = useState('');
  const save = useMutation({
    mutationFn: () => api.addClinicalNote(clientId, { body, appointmentId: visit || null }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['patient', clientId] });
      setBody('');
      setVisit('');
      onClose();
    },
  });
  return (
    <Dialog open={open} onClose={onClose} title="Add a clinical note">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {errorText(save.error) ? <Notice>{errorText(save.error)}</Notice> : null}
        <Field label="Note" hint="Findings, treatment given, products used, advice.">
          {(props) => (
            <Textarea
              {...props}
              required
              autoFocus
              rows={7}
              maxLength={5000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          )}
        </Field>
        <VisitSelect visits={visits} value={visit} onChange={setVisit} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            Save note
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

/** Camera photos can be huge; this scales them to at most 2000px as a JPEG before upload. */
const shrink = async (file: File): Promise<Blob> => {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.86),
    );
    return blob ?? file;
  } catch {
    return file;
  }
};

export const PhotoDialog = ({
  clientId,
  visits,
  open,
  onClose,
}: {
  clientId: string;
  visits: Appointment[];
  open: boolean;
  onClose: () => void;
}) => {
  const { api } = useSignedIn();
  const queryClient = useQueryClient();
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  const [caption, setCaption] = useState('');
  const [visit, setVisit] = useState('');
  const [consent, setConsent] = useState(false);

  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const reset = () => {
    setFile(null);
    setCaption('');
    setVisit('');
    setConsent(false);
  };
  const save = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('No photo');
      return api.uploadRecordPhoto(clientId, await shrink(file), {
        caption: caption.trim() || null,
        appointmentId: visit || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['patient', clientId] });
      reset();
      onClose();
    },
  });
  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    if (chosen) setFile(chosen);
    event.target.value = '';
  };

  return (
    <Dialog
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Add a photo to the record"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {errorText(save.error) ? <Notice>{errorText(save.error)}</Notice> : null}
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={pick}
        />
        <input ref={library} type="file" accept="image/*" className="hidden" onChange={pick} />
        {preview ? (
          <div className="relative overflow-hidden rounded-2xl bg-surface-muted">
            <img src={preview} alt="" className="max-h-80 w-full object-contain" />
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="absolute right-3 bottom-3"
              onClick={() => setFile(null)}
            >
              Retake
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => camera.current?.click()}
              className="flex flex-col items-center gap-2 rounded-2xl bg-brand p-6 font-semibold text-on-brand transition hover:opacity-90"
            >
              <Camera className="size-7" /> Take photo
            </button>
            <button
              type="button"
              onClick={() => library.current?.click()}
              className="flex flex-col items-center gap-2 rounded-2xl bg-surface p-6 font-semibold text-ink ring-1 ring-line transition hover:ring-brand"
            >
              <ImagePlus className="size-7 text-brand" /> Choose a file
            </button>
          </div>
        )}
        <Field label="Caption" hint="Optional, e.g. “Left cheek, before treatment”.">
          {(props) => (
            <Input
              {...props}
              maxLength={140}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          )}
        </Field>
        <VisitSelect visits={visits} value={visit} onChange={setVisit} />
        <label className="flex items-start gap-3 rounded-2xl bg-warn-soft p-4 text-sm text-ink">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--brand)]"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          The patient agreed to this photo being taken and kept in their record.
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending} disabled={!file || !consent}>
            Save photo
          </Button>
        </div>
      </form>
    </Dialog>
  );
};

const emptyItem = (): PrescriptionItem => ({
  medicine: '',
  dose: '',
  frequency: '',
  duration: '',
  notes: '',
});

export const PrescriptionDialog = ({
  patient,
  visits,
  open,
  onClose,
}: {
  patient: { id: string; name: string; phone: string };
  visits: Appointment[];
  open: boolean;
  onClose: () => void;
}) => {
  const { api } = useSignedIn();
  const business = useBusiness();
  const queryClient = useQueryClient();
  const print = usePrintPrescription();
  const [items, setItems] = useState<PrescriptionItem[]>([emptyItem()]);
  const [advice, setAdvice] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [visit, setVisit] = useState('');
  const [andPrint, setAndPrint] = useState(true);

  const setItem = (index: number, key: keyof PrescriptionItem, value: string) =>
    setItems((list) => list.map((item, i) => (i === index ? { ...item, [key]: value } : item)));

  const save = useMutation({
    mutationFn: (_popup: Window | null) =>
      api.addPrescription(patient.id, {
        items: items.filter((i) => i.medicine.trim()),
        advice: advice.trim() || null,
        followUpOn: followUp || null,
        appointmentId: visit || null,
      }),
    onError: (_error, popup) => popup?.close(),
    onSuccess: async (rx, popup) => {
      await queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      setItems([emptyItem()]);
      setAdvice('');
      setFollowUp('');
      setVisit('');
      onClose();
      if (popup) await print(patient, rx, { popup }).catch(() => undefined);
    },
  });

  return (
    <Dialog open={open} onClose={onClose} title={`Prescription for ${patient.name}`}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          // Opened inside the click so the browser does not block it; filled once saved.
          save.mutate(andPrint ? window.open('', '_blank') : null);
        }}
      >
        {errorText(save.error) ? <Notice>{errorText(save.error)}</Notice> : null}
        <ol className="flex flex-col gap-3">
          {items.map((item, index) => (
            <li key={index} className="rounded-2xl bg-canvas p-3 ring-1 ring-line">
              <div className="flex items-center gap-2">
                <span className="num grid size-7 shrink-0 place-items-center rounded-lg bg-brand text-xs font-bold text-on-brand">
                  {index + 1}
                </span>
                <Input
                  aria-label="Medicine"
                  placeholder="Medicine and strength"
                  required={index === 0}
                  value={item.medicine}
                  onChange={(e) => setItem(index, 'medicine', e.target.value)}
                />
                {items.length > 1 ? (
                  <button
                    type="button"
                    aria-label="Remove medicine"
                    onClick={() => setItems((list) => list.filter((_, i) => i !== index))}
                    className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-faint hover:bg-bad-soft hover:text-bad"
                  >
                    <Trash2 className="size-4" />
                  </button>
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 pl-9">
                <Input
                  aria-label="Dose"
                  placeholder="Dose"
                  value={item.dose}
                  onChange={(e) => setItem(index, 'dose', e.target.value)}
                />
                <Input
                  aria-label="How often"
                  placeholder="Frequency"
                  value={item.frequency}
                  onChange={(e) => setItem(index, 'frequency', e.target.value)}
                />
                <Input
                  aria-label="For how long"
                  placeholder="Duration"
                  value={item.duration}
                  onChange={(e) => setItem(index, 'duration', e.target.value)}
                />
              </div>
              <div className="mt-2 pl-9">
                <Input
                  aria-label="Instructions"
                  placeholder="Instructions, e.g. after meals"
                  value={item.notes}
                  onChange={(e) => setItem(index, 'notes', e.target.value)}
                />
              </div>
            </li>
          ))}
        </ol>
        {items.length < 20 ? (
          <button
            type="button"
            onClick={() => setItems((list) => [...list, emptyItem()])}
            className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line py-2.5 text-sm font-semibold text-brand-ink transition hover:border-brand hover:bg-brand-soft"
          >
            <Plus className="size-4" /> Add medicine
          </button>
        ) : null}
        <Field label="Advice" hint="Optional: care instructions, diet, things to avoid.">
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              maxLength={2000}
              value={advice}
              onChange={(e) => setAdvice(e.target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Follow-up on" hint="Optional.">
            {(props) => (
              <Input
                {...props}
                type="date"
                min={todayIn(business.timezone)}
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
              />
            )}
          </Field>
          <VisitSelect visits={visits} value={visit} onChange={setVisit} />
        </div>
        <label className="flex items-center gap-3 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4 accent-[var(--brand)]"
            checked={andPrint}
            onChange={(e) => setAndPrint(e.target.checked)}
          />
          Open it for printing after saving
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={save.isPending}
            icon={andPrint ? <Printer className="size-4" /> : undefined}
          >
            {andPrint ? 'Save and print' : 'Save prescription'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
