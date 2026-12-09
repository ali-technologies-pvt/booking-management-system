import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarCheck,
  Camera,
  ChevronRight,
  FileSignature,
  FileText,
  Mail,
  NotebookPen,
  Phone,
  Pill,
  Printer,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  can,
  formKindLabel,
  type FormSubmissionSummary,
  type PatientRecord,
  type Prescription,
} from '@platform/contracts';
import { formatDay, formatShortDate, formatTime } from '@platform/sdk';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  PageHeader,
  PeopleArt,
  Segmented,
  Skeleton,
} from '@platform/ui';
import { useBranches } from '../../app/branches';
import { useBusiness } from '../../app/business';
import { BranchTag } from '../../components/branch-switcher';
import { useSignedIn } from '../../app/session';
import { useNow } from '../../lib/use-now';
import { statusLabel } from '../today/appointment-row';
import { DesignDialog } from './design-dialog';
import { NoteDialog, PhotoDialog, PrescriptionDialog } from './record-dialogs';
import { usePrintPrescription } from './use-print';
import { FormLinkButtons, FormsPill, useFormsStatus } from '../forms/form-link';
import { SubmissionDialog } from '../forms/submission-dialog';

const useDebounced = (value: string, ms = 250) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
};

/** Find a patient by name or phone number, then open their full record. */
export const PatientsPage = () => {
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const [designing, setDesigning] = useState(false);
  const results = useQuery({
    queryKey: ['patients', search],
    queryFn: () => api.searchPatients(search),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle="Search by name or phone number to see a patient's full history."
        actions={
          can(session.user.role, 'manageRecordDesign') ? (
            <Button
              variant="secondary"
              icon={<Settings2 className="size-4" />}
              onClick={() => setDesigning(true)}
            >
              Prescription design
            </Button>
          ) : undefined
        }
      />
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-ink-faint" />
        <Input
          autoFocus
          type="search"
          inputMode="search"
          aria-label="Search patients"
          placeholder="Name or phone number"
          className="h-14 pl-12 text-base"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>

      {results.isPending ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : (results.data ?? []).length === 0 ? (
        <EmptyState
          art={<PeopleArt />}
          title={search ? 'No patient found' : 'No patients yet'}
          body={
            search
              ? 'Check the spelling or try the last digits of their phone number.'
              : 'Patients appear here after their first booking.'
          }
        />
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2">
          {(results.data ?? []).map((p) => (
            <li key={p.id}>
              <Link
                to={`/patients/${p.id}`}
                className="flex items-center gap-4 rounded-[var(--radius-card)] bg-surface p-4 ring-1 ring-line transition hover:ring-brand"
              >
                <Avatar name={p.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{p.name}</span>
                  <span className="block truncate text-sm text-ink-muted">{p.phone}</span>
                </span>
                <span className="hidden text-right text-xs text-ink-faint sm:block">
                  <span className="block font-semibold text-ink">
                    {p.visits} {p.visits === 1 ? 'visit' : 'visits'}
                  </span>
                  {p.lastVisitAt
                    ? `Last ${formatDay(p.lastVisitAt, business.timezone, business.country)}`
                    : 'No visits yet'}
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-faint" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <DesignDialog open={designing} onClose={() => setDesigning(false)} />
    </>
  );
};

/** Loads a private record photo with the signed-in token and shows it. */
const PrivatePhoto = ({ id, className }: { id: string; className?: string }) => {
  const { api } = useSignedIn();
  const blob = useQuery({
    queryKey: ['record-photo', id],
    queryFn: () => api.recordPhoto(id),
    staleTime: Infinity,
  });
  const url = useMemo(() => (blob.data ? URL.createObjectURL(blob.data) : null), [blob.data]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  if (!url) return <div className={`sheen bg-surface-muted ${className ?? ''}`} />;
  return <img src={url} alt="" className={`object-cover ${className ?? ''}`} />;
};

type Entry =
  | { kind: 'visit'; at: string; visit: PatientRecord['appointments'][number] }
  | { kind: 'note'; at: string; note: PatientRecord['notes'][number] }
  | { kind: 'rx'; at: string; rx: Prescription }
  | { kind: 'photo'; at: string; photo: PatientRecord['photos'][number] }
  | { kind: 'form'; at: string; form: FormSubmissionSummary };

const TimelineItem = ({
  icon,
  tone,
  title,
  meta,
  children,
}: {
  icon: ReactNode;
  tone: string;
  title: ReactNode;
  meta: string;
  children?: ReactNode;
}) => (
  <li className="relative flex gap-4 pb-6 last:pb-0">
    <span className="absolute top-10 bottom-0 left-[19px] w-px bg-line" aria-hidden />
    <span className={`relative grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>
      {icon}
    </span>
    <div className="min-w-0 flex-1 pt-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="font-semibold text-ink">{title}</p>
        <p className="text-xs text-ink-faint">{meta}</p>
      </div>
      {children}
    </div>
  </li>
);

const RxSummary = ({ rx }: { rx: Prescription }) => (
  <ul className="mt-2 flex flex-col gap-1 rounded-2xl bg-canvas p-3 text-sm ring-1 ring-line">
    {rx.items.map((item, i) => (
      <li key={i}>
        <span className="font-semibold text-ink">{item.medicine}</span>
        <span className="text-ink-muted">
          {[item.dose, item.frequency, item.duration].filter(Boolean).length
            ? `, ${[item.dose, item.frequency, item.duration].filter(Boolean).join(', ')}`
            : ''}
        </span>
      </li>
    ))}
    {rx.advice ? <li className="mt-1 text-ink-muted italic">{rx.advice}</li> : null}
  </ul>
);

/** The whole record of one patient: visits, notes, prescriptions and photos. */
export const PatientRecordPage = () => {
  const { id = '' } = useParams();
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const { multi, nameOf } = useBranches();
  const queryClient = useQueryClient();
  const print = usePrintPrescription();
  const [tab, setTab] = useState<'all' | 'rx' | 'photos' | 'visits' | 'forms'>('all');
  const [openForm, setOpenForm] = useState<string | null>(null);
  const forms = useQuery({ queryKey: ['patient-forms', id], queryFn: () => api.patientForms(id) });
  const [dialog, setDialog] = useState<'note' | 'photo' | 'rx' | null>(null);
  const [viewing, setViewing] = useState<PatientRecord['photos'][number] | null>(null);
  const record = useQuery({ queryKey: ['patient', id], queryFn: () => api.patientRecord(id) });
  const removePhoto = useMutation({
    mutationFn: api.removeRecordPhoto,
    onSuccess: async () => {
      setViewing(null);
      await queryClient.invalidateQueries({ queryKey: ['patient', id] });
    },
  });

  const now = useNow(60_000);
  const upcomingIds = (record.data?.appointments ?? [])
    .filter(
      (a) =>
        (a.status === 'confirmed' || a.status === 'pending_payment' || a.status === 'checked_in') &&
        Date.parse(a.endsAt) > now,
    )
    .map((a) => a.id);
  const formsStatus = useFormsStatus(upcomingIds);

  if (record.isPending) return <Skeleton className="h-96" />;
  if (!record.data) {
    return (
      <EmptyState
        title="Patient not found"
        body="They may have been removed."
        action={<Link to="/patients">Back to patients</Link>}
      />
    );
  }
  const { patient, appointments, notes, prescriptions, photos } = record.data;
  const day = (iso: string) => formatDay(iso, business.timezone, business.country);
  const when = (iso: string) =>
    `${day(iso)}, ${formatTime(iso, business.timezone, business.country)}`;
  const forPrint = { name: patient.name, phone: patient.phone };

  const entries: Entry[] = [
    ...appointments.map((visit) => ({ kind: 'visit' as const, at: visit.startsAt, visit })),
    ...notes.map((note) => ({ kind: 'note' as const, at: note.createdAt, note })),
    ...prescriptions.map((rx) => ({ kind: 'rx' as const, at: rx.createdAt, rx })),
    ...photos.map((photo) => ({ kind: 'photo' as const, at: photo.takenAt, photo })),
    ...(forms.data ?? []).map((form) => ({ kind: 'form' as const, at: form.submittedAt, form })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const printButton = (rx: Prescription) => (
    <Button
      size="sm"
      variant="secondary"
      icon={<Printer className="size-4" />}
      onClick={() => void print(forPrint, rx).catch(() => undefined)}
    >
      Print
    </Button>
  );

  // Patient records are shared by every branch; each entry says where it happened.
  const at = (id: string | null | undefined) =>
    multi && id ? <BranchTag name={nameOf(id)} className="mt-1.5" /> : null;

  const renderEntry = (entry: Entry) => {
    switch (entry.kind) {
      case 'visit':
        return (
          <TimelineItem
            key={`v-${entry.visit.id}`}
            icon={<CalendarCheck className="size-5" />}
            tone="bg-surface-muted text-ink-muted"
            title={
              <>
                {entry.visit.service.name}
                {entry.visit.service.packageName ? `, ${entry.visit.service.packageName}` : ''}{' '}
                <Badge tone={statusLabel[entry.visit.status].tone}>
                  {statusLabel[entry.visit.status].label}
                </Badge>
              </>
            }
            meta={when(entry.visit.startsAt)}
          >
            <p className="text-sm text-ink-muted">With {entry.visit.staff.displayName}</p>
            {at(entry.visit.branch?.id)}
            {entry.visit.notes ? (
              <p className="mt-1 text-sm text-ink-muted">Booking note: {entry.visit.notes}</p>
            ) : null}
            {upcomingIds.includes(entry.visit.id) &&
            (formsStatus.data?.[entry.visit.id]?.required ?? 0) > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <FormsPill status={formsStatus.data?.[entry.visit.id]} />
                {(formsStatus.data?.[entry.visit.id]?.done ?? 0) <
                (formsStatus.data?.[entry.visit.id]?.required ?? 0) ? (
                  <FormLinkButtons appointmentId={entry.visit.id} />
                ) : null}
              </div>
            ) : null}
          </TimelineItem>
        );
      case 'note':
        return (
          <TimelineItem
            key={`n-${entry.note.id}`}
            icon={<NotebookPen className="size-5" />}
            tone="bg-brand-soft text-brand-ink"
            title="Clinical note"
            meta={`${when(entry.note.createdAt)} by ${entry.note.authorName}`}
          >
            <p className="mt-1 text-sm whitespace-pre-line text-ink">{entry.note.body}</p>
            {at(entry.note.branchId)}
          </TimelineItem>
        );
      case 'rx':
        return (
          <TimelineItem
            key={`r-${entry.rx.id}`}
            icon={<Pill className="size-5" />}
            tone="bg-brand text-on-brand"
            title="Prescription"
            meta={`${when(entry.rx.createdAt)} by ${entry.rx.prescriberName}`}
          >
            <RxSummary rx={entry.rx} />
            {at(entry.rx.branchId)}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {printButton(entry.rx)}
              {entry.rx.followUpOn ? (
                <Badge tone="warn">
                  Follow-up {formatShortDate(entry.rx.followUpOn, business.country)}
                </Badge>
              ) : null}
            </div>
          </TimelineItem>
        );
      case 'form':
        return formEntry(entry.form);
      case 'photo':
        return (
          <TimelineItem
            key={`p-${entry.photo.id}`}
            icon={<Camera className="size-5" />}
            tone="bg-brand-accent text-on-accent"
            title={entry.photo.caption ?? 'Photo'}
            meta={`${when(entry.photo.takenAt)} by ${entry.photo.authorName}`}
          >
            <button
              type="button"
              onClick={() => setViewing(entry.photo)}
              className="mt-2 block overflow-hidden rounded-xl ring-1 ring-line"
            >
              <PrivatePhoto id={entry.photo.id} className="size-28" />
            </button>
            {at(entry.photo.branchId)}
          </TimelineItem>
        );
    }
  };

  const formEntry = (form: FormSubmissionSummary) => (
    <TimelineItem
      key={`f-${form.id}`}
      icon={<FileSignature className="size-5" />}
      tone={form.voided ? 'bg-surface-muted text-ink-faint' : 'bg-brand-accent text-on-accent'}
      title={
        <>
          {form.title}{' '}
          {form.voided ? (
            <Badge tone="bad">Voided</Badge>
          ) : form.current ? (
            <Badge tone="good">{form.signed ? 'Signed' : 'Sent'}</Badge>
          ) : (
            <Badge tone="warn">Older version</Badge>
          )}
        </>
      }
      meta={`${when(form.submittedAt)} by ${form.signerName}`}
    >
      <p className="text-sm text-ink-muted">
        {formKindLabel[form.kind]}, version {form.version}
      </p>
      {at(form.branchId)}
      <div className="mt-2">
        <Button
          size="sm"
          variant="secondary"
          icon={<FileText className="size-4" />}
          onClick={() => setOpenForm(form.id)}
        >
          Open
        </Button>
      </div>
    </TimelineItem>
  );

  const shown =
    tab === 'all'
      ? entries
      : entries.filter((e) =>
          tab === 'rx'
            ? e.kind === 'rx'
            : tab === 'visits'
              ? e.kind === 'visit'
              : tab === 'forms'
                ? e.kind === 'form'
                : false,
        );

  return (
    <>
      <Link
        to="/patients"
        className="mb-4 flex w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All patients
      </Link>

      <Card className="relative mb-6 overflow-hidden p-6">
        <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-brand" />
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={patient.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[1.75rem] leading-tight font-bold text-ink">
              {patient.name}
            </h1>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-muted">
              <a href={`tel:${patient.phone}`} className="flex items-center gap-1.5 hover:text-ink">
                <Phone className="size-4" /> {patient.phone}
              </a>
              <a
                href={`mailto:${patient.email}`}
                className="flex min-w-0 items-center gap-1.5 hover:text-ink"
              >
                <Mail className="size-4" /> <span className="truncate">{patient.email}</span>
              </a>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={<Pill className="size-4" />} onClick={() => setDialog('rx')}>
              Write prescription
            </Button>
            <Button
              variant="secondary"
              icon={<NotebookPen className="size-4" />}
              onClick={() => setDialog('note')}
            >
              Add note
            </Button>
            <Button
              variant="secondary"
              icon={<Camera className="size-4" />}
              onClick={() => setDialog('photo')}
            >
              Photo
            </Button>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5 sm:grid-cols-4">
          {[
            ['Visits', String(patient.visits)],
            ['Last visit', patient.lastVisitAt ? day(patient.lastVisitAt) : 'None yet'],
            ['Next visit', patient.nextVisitAt ? when(patient.nextVisitAt) : 'Not booked'],
            ['Forms signed', String((forms.data ?? []).filter((f) => !f.voided).length)],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs font-medium text-ink-faint">{label}</dt>
              <dd className="mt-0.5 truncate font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="mb-5 overflow-x-auto">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'all', label: `Everything (${entries.length})` },
            { value: 'forms', label: `Forms (${forms.data?.length ?? 0})` },
            { value: 'rx', label: `Prescriptions (${prescriptions.length})` },
            { value: 'photos', label: `Photos (${photos.length})` },
            { value: 'visits', label: `Visits (${appointments.length})` },
          ]}
        />
      </div>

      {tab === 'photos' ? (
        photos.length === 0 ? (
          <EmptyState
            icon={<Camera />}
            title="No photos yet"
            body="Take before and after photos with the camera. They stay private to the clinic."
            action={<Button onClick={() => setDialog('photo')}>Take a photo</Button>}
          />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {photos.map((photo) => (
              <li key={photo.id}>
                <button
                  type="button"
                  onClick={() => setViewing(photo)}
                  className="block w-full overflow-hidden rounded-2xl text-left ring-1 ring-line transition hover:ring-brand"
                >
                  <PrivatePhoto id={photo.id} className="aspect-square w-full" />
                  <span className="block truncate bg-surface px-3 py-2 text-xs text-ink-muted">
                    {photo.caption ?? day(photo.takenAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : shown.length === 0 ? (
        <EmptyState
          icon={<FileText />}
          title="Nothing here yet"
          body="Visits, notes, prescriptions and photos for this patient will show here."
        />
      ) : (
        <Card className="p-6">
          <ol>{shown.map(renderEntry)}</ol>
        </Card>
      )}

      <SubmissionDialog id={openForm} clientId={patient.id} onClose={() => setOpenForm(null)} />
      <NoteDialog
        clientId={patient.id}
        visits={appointments}
        open={dialog === 'note'}
        onClose={() => setDialog(null)}
      />
      <PhotoDialog
        clientId={patient.id}
        visits={appointments}
        open={dialog === 'photo'}
        onClose={() => setDialog(null)}
      />
      <PrescriptionDialog
        patient={{ id: patient.id, name: patient.name, phone: patient.phone }}
        visits={appointments}
        open={dialog === 'rx'}
        onClose={() => setDialog(null)}
      />
      <Dialog
        open={viewing !== null}
        onClose={() => setViewing(null)}
        title={viewing?.caption ?? 'Photo'}
      >
        {viewing ? (
          <div className="flex flex-col gap-3">
            <PrivatePhoto
              id={viewing.id}
              className="max-h-[70dvh] w-full rounded-2xl object-contain"
            />
            <div className="flex items-center justify-between gap-3 text-sm text-ink-muted">
              <span>
                {when(viewing.takenAt)} by {viewing.authorName}
              </span>
              {can(session.user.role, 'manageStaff') ? (
                <Button
                  size="sm"
                  variant="danger"
                  loading={removePhoto.isPending}
                  icon={<Trash2 className="size-4" />}
                  onClick={() => removePhoto.mutate(viewing.id)}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
};
