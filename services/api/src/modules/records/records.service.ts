import { and, desc, eq } from 'drizzle-orm';
import type {
  AddClinicalNoteInput,
  AddPrescriptionInput,
  ClinicalNote,
  PatientRecord,
  Prescription,
  PrescriptionDesign,
  PrescriptionItem,
  RecordPhoto,
  UpdatePrescriptionDesignInput,
} from '@platform/contracts';
import { defaultPrescriptionDesign, letterheadTypes } from '@platform/contracts';
import {
  appointments,
  auditLogs,
  clinicalNotes,
  prescriptionDesigns,
  prescriptions,
  recordPhotos,
  staff,
  users,
  type Database,
} from '@platform/db';
import { decryptJson, decryptSecret, encryptJson, encryptSecret } from '@platform/secrets';
import type { AuthContext } from '../../env';
import { newId } from '../../lib/ids';
import { notFound } from '../../lib/errors';
import { listAppointments } from '../appointments/appointments.repository';
import { findClient } from '../clients/clients.repository';
import { linkedStaffId } from '../team/team.service';

/** Every read and change of a patient record leaves a line in the audit log. */
export const auditRecord = (
  db: Database,
  actor: AuthContext,
  action: string,
  entity: string,
  entityId: string,
  note: string | null = null,
) =>
  db.insert(auditLogs).values({
    id: newId(),
    tenantId: actor.tenantId,
    actorUserId: actor.impersonatorId ?? actor.userId,
    action,
    entity,
    entityId,
    note,
  });

/** Who is writing: their name, and their title from their calendar column if they have one. */
const author = async (db: Database, actor: AuthContext) => {
  const user = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, actor.userId))
    .get();
  const staffId = await linkedStaffId(db, actor.tenantId, actor.userId);
  const column = staffId
    ? await db
        .select({ displayName: staff.displayName, title: staff.title, branchId: staff.branchId })
        .from(staff)
        .where(eq(staff.id, staffId))
        .get()
    : undefined;
  return {
    name: column?.displayName ?? user?.name ?? 'Team member',
    title: column?.title ?? null,
    branchId: column?.branchId ?? null,
  };
};

/**
 * Which branch a new note, photo or prescription is tagged with: the visit's branch, else the
 * branch picked in the switcher, else the branch the writer works at.
 */
const entryBranch = async (
  db: Database,
  tenantId: string,
  appointmentId: string | null,
  picked: string | null,
  writerBranch: string | null,
): Promise<string | null> => {
  if (appointmentId) {
    const visit = await db
      .select({ branchId: appointments.branchId })
      .from(appointments)
      .where(and(eq(appointments.tenantId, tenantId), eq(appointments.id, appointmentId)))
      .get();
    if (visit) return visit.branchId;
  }
  return picked ?? writerBranch;
};

const iso = (ms: number) => new Date(ms).toISOString();

interface PrescriptionData {
  items: PrescriptionItem[];
  advice: string | null;
}

/** The whole record for one patient, newest first. Throws when the client is not this tenant's. */
export const loadPatientRecord = async (
  db: Database,
  key: string,
  tenantId: string,
  clientId: string,
  nowMs = Date.now(),
): Promise<PatientRecord> => {
  const client = await findClient(db, tenantId, clientId);
  if (!client) throw notFound('Patient');
  const scope = and(eq(clinicalNotes.tenantId, tenantId), eq(clinicalNotes.clientId, clientId));
  const [history, noteRows, photoRows, rxRows] = await Promise.all([
    listAppointments(db, tenantId, { from: 0, to: Number.MAX_SAFE_INTEGER, clientId }),
    db.select().from(clinicalNotes).where(scope).orderBy(desc(clinicalNotes.createdAt)).all(),
    db
      .select()
      .from(recordPhotos)
      .where(and(eq(recordPhotos.tenantId, tenantId), eq(recordPhotos.clientId, clientId)))
      .orderBy(desc(recordPhotos.takenAt))
      .all(),
    db
      .select()
      .from(prescriptions)
      .where(and(eq(prescriptions.tenantId, tenantId), eq(prescriptions.clientId, clientId)))
      .orderBy(desc(prescriptions.createdAt))
      .all(),
  ]);

  const visited = history.filter((a) => a.status === 'checked_in' || a.status === 'completed');
  const upcoming = history
    .filter((a) => a.status === 'confirmed' && Date.parse(a.startsAt) >= nowMs)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const last =
    visited
      .map((a) => a.startsAt)
      .sort()
      .at(-1) ?? null;

  const notes: ClinicalNote[] = await Promise.all(
    noteRows.map(async (row) => ({
      id: row.id,
      appointmentId: row.appointmentId,
      branchId: row.branchId,
      body: await decryptSecret(row.bodyEncrypted, key),
      authorName: row.authorName,
      createdAt: iso(row.createdAt),
    })),
  );
  const photos: RecordPhoto[] = photoRows.map((row) => ({
    id: row.id,
    appointmentId: row.appointmentId,
    branchId: row.branchId,
    caption: row.caption,
    authorName: row.authorName,
    takenAt: iso(row.takenAt),
  }));
  const rx: Prescription[] = await Promise.all(rxRows.map((row) => toPrescription(row, key)));

  return {
    patient: {
      ...client,
      visits: visited.length,
      spentMinor: visited.reduce((sum, a) => sum + a.priceMinor, 0),
      lastVisitAt: last,
      nextVisitAt: upcoming[0]?.startsAt ?? null,
      branchIds: [...new Set(history.map((a) => a.branch?.id).filter((id) => id !== undefined))],
    },
    appointments: [...history].sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    notes,
    photos,
    prescriptions: rx,
  };
};

const toPrescription = async (
  row: typeof prescriptions.$inferSelect,
  key: string,
): Promise<Prescription> => {
  const data = await decryptJson<PrescriptionData>(row.dataEncrypted, key);
  return {
    id: row.id,
    appointmentId: row.appointmentId,
    branchId: row.branchId,
    items: data.items,
    advice: data.advice,
    followUpOn: row.followUpOn,
    prescriberName: row.prescriberName,
    prescriberTitle: row.prescriberTitle,
    createdAt: iso(row.createdAt),
  };
};

export const addNote = async (
  db: Database,
  key: string,
  actor: AuthContext,
  clientId: string,
  input: AddClinicalNoteInput,
  pickedBranch: string | null = null,
): Promise<ClinicalNote> => {
  if (!(await findClient(db, actor.tenantId, clientId))) throw notFound('Patient');
  const who = await author(db, actor);
  const row = {
    id: newId(),
    tenantId: actor.tenantId,
    clientId,
    appointmentId: input.appointmentId,
    branchId: await entryBranch(
      db,
      actor.tenantId,
      input.appointmentId,
      pickedBranch,
      who.branchId,
    ),
    authorUserId: actor.userId,
    authorName: who.name,
    bodyEncrypted: await encryptSecret(input.body, key),
    createdAt: Date.now(),
  };
  await db.batch([
    db.insert(clinicalNotes).values(row),
    auditRecord(db, actor, 'records.note_added', 'client', clientId),
  ]);
  return {
    id: row.id,
    appointmentId: row.appointmentId,
    branchId: row.branchId,
    body: input.body,
    authorName: who.name,
    createdAt: iso(row.createdAt),
  };
};

export const addPrescription = async (
  db: Database,
  key: string,
  actor: AuthContext,
  clientId: string,
  input: AddPrescriptionInput,
  pickedBranch: string | null = null,
): Promise<Prescription> => {
  if (!(await findClient(db, actor.tenantId, clientId))) throw notFound('Patient');
  const who = await author(db, actor);
  const row = {
    id: newId(),
    tenantId: actor.tenantId,
    clientId,
    appointmentId: input.appointmentId,
    branchId: await entryBranch(
      db,
      actor.tenantId,
      input.appointmentId,
      pickedBranch,
      who.branchId,
    ),
    prescriberUserId: actor.userId,
    prescriberName: who.name,
    prescriberTitle: who.title,
    dataEncrypted: await encryptJson({ items: input.items, advice: input.advice }, key),
    followUpOn: input.followUpOn,
    createdAt: Date.now(),
  };
  await db.batch([
    db.insert(prescriptions).values(row),
    auditRecord(db, actor, 'records.prescription_added', 'client', clientId),
  ]);
  return toPrescription(row, key);
};

export const addPhotoRow = async (
  db: Database,
  actor: AuthContext,
  input: {
    clientId: string;
    storageKey: string;
    caption: string | null;
    appointmentId: string | null;
  },
  pickedBranch: string | null = null,
): Promise<RecordPhoto> => {
  const who = await author(db, actor);
  const row = {
    id: newId(),
    tenantId: actor.tenantId,
    ...input,
    branchId: await entryBranch(
      db,
      actor.tenantId,
      input.appointmentId,
      pickedBranch,
      who.branchId,
    ),
    authorUserId: actor.userId,
    authorName: who.name,
    consentAt: Date.now(),
    takenAt: Date.now(),
  };
  await db.batch([
    db.insert(recordPhotos).values(row),
    auditRecord(db, actor, 'records.photo_added', 'client', input.clientId),
  ]);
  return {
    id: row.id,
    appointmentId: row.appointmentId,
    branchId: row.branchId,
    caption: row.caption,
    authorName: who.name,
    takenAt: iso(row.takenAt),
  };
};

export const loadDesign = async (db: Database, tenantId: string): Promise<PrescriptionDesign> => {
  const row = await db
    .select()
    .from(prescriptionDesigns)
    .where(eq(prescriptionDesigns.tenantId, tenantId))
    .get();
  if (!row) return defaultPrescriptionDesign;
  const type = letterheadTypes.find((t) => t === row.letterheadType);
  return {
    letterhead:
      row.letterheadKey && type && row.letterheadAt
        ? { type, name: row.letterheadName ?? 'Letterhead', uploadedAt: iso(row.letterheadAt) }
        : null,
    marginTopMm: row.marginTopMm,
    marginBottomMm: row.marginBottomMm,
    marginSideMm: row.marginSideMm,
    doctorLine: row.doctorLine,
    footer: row.footer,
  };
};

export const saveDesign = async (
  db: Database,
  tenantId: string,
  input: UpdatePrescriptionDesignInput,
) => {
  await db
    .insert(prescriptionDesigns)
    .values({ tenantId, ...input })
    .onConflictDoUpdate({
      target: prescriptionDesigns.tenantId,
      set: { ...input, updatedAt: Date.now() },
    });
};
