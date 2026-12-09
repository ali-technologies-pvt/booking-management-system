import { and, desc, eq, inArray } from 'drizzle-orm';
import {
  checkFormAnswers,
  coveringSubmission,
  findFormStarter,
  formAppliesTo,
  formContentSchema,
  formNeedsAnswer,
  type Appointment,
  type BookingForms,
  type ClientForm,
  type FormAnswers,
  type FormContent,
  type FormRule,
  type FormsSummary,
  type FormSubmission,
  type FormSubmissionSummary,
  type FormTemplate,
  type SaveFormValues,
} from '@platform/contracts';
import {
  appointments,
  auditLogs,
  branches,
  formSubmissions,
  formTemplates,
  formVersions,
  services,
  staff,
  users,
  type Database,
} from '@platform/db';
import { decryptJson, decryptSecret, encryptJson, encryptSecret } from '@platform/secrets';
import type { AuthContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { findAppointment } from '../appointments/appointments.repository';
import { findClient } from '../clients/clients.repository';
import { auditRecord } from '../records/records.service';

const iso = (ms: number) => new Date(ms).toISOString();

type TemplateRow = typeof formTemplates.$inferSelect;

const contentOf = (raw: unknown): FormContent => formContentSchema.parse(raw);

/** Keeps only the wording, so a save that changes nothing else does not make a new version. */
const sameContent = (a: FormContent, b: FormContent) =>
  JSON.stringify(formContentSchema.parse(a)) === JSON.stringify(formContentSchema.parse(b));

const toTemplate = (row: TemplateRow, content: FormContent, submissions: number): FormTemplate => ({
  ...content,
  id: row.id,
  audience: { serviceIds: row.serviceIds ?? null, branchIds: row.branchIds ?? null },
  validForDays: row.validForDays,
  active: row.active,
  version: row.currentVersion,
  versionId: row.currentVersionId,
  minVersion: row.minVersion,
  starter: row.starter,
  submissions,
  updatedAt: iso(row.updatedAt),
});

/** Every form of a business with the wording of its current version. */
const loadTemplates = async (db: Database, tenantId: string, onlyActive = false) => {
  const rows = await db
    .select({ template: formTemplates, content: formVersions.content })
    .from(formTemplates)
    .innerJoin(formVersions, eq(formVersions.id, formTemplates.currentVersionId))
    .where(
      onlyActive
        ? and(eq(formTemplates.tenantId, tenantId), eq(formTemplates.active, true))
        : eq(formTemplates.tenantId, tenantId),
    )
    .orderBy(formTemplates.createdAt)
    .all();
  return rows.map((r) => ({ row: r.template, content: contentOf(r.content) }));
};

const submissionCounts = async (db: Database, tenantId: string) => {
  const rows = await db
    .select({ templateId: formSubmissions.templateId })
    .from(formSubmissions)
    .where(eq(formSubmissions.tenantId, tenantId))
    .all();
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.templateId, (counts.get(r.templateId) ?? 0) + 1);
  return counts;
};

export const listForms = async (db: Database, tenantId: string): Promise<FormTemplate[]> => {
  const [templates, counts] = await Promise.all([
    loadTemplates(db, tenantId),
    submissionCounts(db, tenantId),
  ]);
  return templates.map(({ row, content }) => toTemplate(row, content, counts.get(row.id) ?? 0));
};

export const getForm = async (
  db: Database,
  tenantId: string,
  id: string,
): Promise<FormTemplate> => {
  const form = (await listForms(db, tenantId)).find((f) => f.id === id);
  if (!form) throw notFound('Form');
  return form;
};

/** Treatments and branches picked for a form must be this business's own. */
const checkAudience = async (db: Database, tenantId: string, input: SaveFormValues) => {
  const { serviceIds, branchIds } = input.audience;
  if (serviceIds) {
    const found = await db
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.tenantId, tenantId), inArray(services.id, serviceIds)))
      .all();
    if (found.length !== new Set(serviceIds).size)
      throw new AppError('VALIDATION_FAILED', 'One of the treatments was not found');
  }
  if (branchIds) {
    const found = await db
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), inArray(branches.id, branchIds)))
      .all();
    if (found.length !== new Set(branchIds).size)
      throw new AppError('VALIDATION_FAILED', 'One of the branches was not found');
  }
};

const contentFrom = (input: SaveFormValues): FormContent =>
  formContentSchema.parse({
    kind: input.kind,
    title: input.title,
    intro: input.intro,
    fields: input.fields,
    signature: input.signature,
  });

export const createForm = async (
  db: Database,
  actor: AuthContext,
  input: SaveFormValues | { starter: string },
): Promise<FormTemplate> => {
  let values: SaveFormValues;
  let starter: string | null = null;
  if ('starter' in input && !('kind' in input)) {
    const found = findFormStarter(input.starter);
    if (!found) throw new AppError('VALIDATION_FAILED', 'That template was not found');
    starter = found.key;
    values = {
      ...found.content,
      audience: { serviceIds: null, branchIds: null },
      validForDays: found.validForDays,
      active: true,
      resignOlderVersions: false,
    };
  } else {
    values = input as SaveFormValues;
    await checkAudience(db, actor.tenantId, values);
  }
  const id = newId();
  const versionId = newId();
  const now = Date.now();
  await db.batch([
    db.insert(formTemplates).values({
      id,
      tenantId: actor.tenantId,
      kind: values.kind,
      title: values.title,
      starter,
      active: values.active,
      serviceIds: values.audience.serviceIds,
      branchIds: values.audience.branchIds,
      validForDays: values.validForDays,
      minVersion: 1,
      currentVersion: 1,
      currentVersionId: versionId,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(formVersions).values({
      id: versionId,
      tenantId: actor.tenantId,
      templateId: id,
      version: 1,
      content: contentFrom(values),
      createdByUserId: actor.impersonatorId ? null : actor.userId,
      createdAt: now,
    }),
    auditRecord(db, actor, 'forms.created', 'form', id, values.title),
  ]);
  return getForm(db, actor.tenantId, id);
};

/**
 * Saves a form. A change to the wording or questions publishes a new version; signed copies keep
 * pointing at the version the client actually read.
 */
export const saveForm = async (
  db: Database,
  actor: AuthContext,
  id: string,
  input: SaveFormValues,
): Promise<FormTemplate> => {
  const current = (await loadTemplates(db, actor.tenantId)).find((t) => t.row.id === id);
  if (!current) throw notFound('Form');
  await checkAudience(db, actor.tenantId, input);
  const content = contentFrom(input);
  const changed = !sameContent(current.content, content);
  const now = Date.now();
  const version = changed ? current.row.currentVersion + 1 : current.row.currentVersion;
  const versionId = changed ? newId() : current.row.currentVersionId;
  const minVersion = changed && input.resignOlderVersions ? version : current.row.minVersion;
  const update = db
    .update(formTemplates)
    .set({
      kind: input.kind,
      title: input.title,
      active: input.active,
      serviceIds: input.audience.serviceIds,
      branchIds: input.audience.branchIds,
      validForDays: input.validForDays,
      minVersion,
      currentVersion: version,
      currentVersionId: versionId,
      updatedAt: now,
    })
    .where(and(eq(formTemplates.tenantId, actor.tenantId), eq(formTemplates.id, id)));
  const audit = auditRecord(
    db,
    actor,
    changed ? 'forms.published' : 'forms.updated',
    'form',
    id,
    changed ? `Version ${version}${minVersion === version ? ', clients sign again' : ''}` : null,
  );
  if (changed) {
    await db.batch([
      db.insert(formVersions).values({
        id: versionId,
        tenantId: actor.tenantId,
        templateId: id,
        version,
        content,
        createdByUserId: actor.impersonatorId ? null : actor.userId,
        createdAt: now,
      }),
      update,
      audit,
    ]);
  } else {
    await db.batch([update, audit]);
  }
  return getForm(db, actor.tenantId, id);
};

/** Removes a form nobody has filled in. Forms with signed copies are switched off instead. */
export const removeForm = async (
  db: Database,
  actor: AuthContext,
  id: string,
): Promise<{ removed: boolean }> => {
  const form = await getForm(db, actor.tenantId, id);
  if (form.submissions > 0) {
    await db.batch([
      db
        .update(formTemplates)
        .set({ active: false, updatedAt: Date.now() })
        .where(and(eq(formTemplates.tenantId, actor.tenantId), eq(formTemplates.id, id))),
      auditRecord(db, actor, 'forms.archived', 'form', id, form.title),
    ]);
    return { removed: false };
  }
  await db.batch([
    db
      .delete(formTemplates)
      .where(and(eq(formTemplates.tenantId, actor.tenantId), eq(formTemplates.id, id))),
    auditRecord(db, actor, 'forms.deleted', 'form', id, form.title),
  ]);
  return { removed: true };
};

/* -------------------------------------------------------------------------- */
/* Which forms a visit needs                                                  */
/* -------------------------------------------------------------------------- */

type ActiveForm = FormRule & { content: FormContent; version: number; versionId: string };

const activeForms = async (db: Database, tenantId: string): Promise<ActiveForm[]> =>
  (await loadTemplates(db, tenantId, true)).map(({ row, content }) => ({
    id: row.id,
    kind: content.kind,
    fields: content.fields,
    signature: content.signature,
    audience: { serviceIds: row.serviceIds ?? null, branchIds: row.branchIds ?? null },
    active: row.active,
    validForDays: row.validForDays,
    minVersion: row.minVersion,
    content,
    version: row.currentVersion,
    versionId: row.currentVersionId,
  }));

/** A client's signed forms, without opening the answers. */
const pastSubmissions = async (db: Database, tenantId: string, clientIds: string[]) =>
  clientIds.length === 0
    ? []
    : (
        await db
          .select({
            id: formSubmissions.id,
            clientId: formSubmissions.clientId,
            templateId: formSubmissions.templateId,
            version: formSubmissions.version,
            submittedAt: formSubmissions.submittedAt,
            appointmentId: formSubmissions.appointmentId,
            visitStartsAt: appointments.startsAt,
            voidedAt: formSubmissions.voidedAt,
          })
          .from(formSubmissions)
          .leftJoin(appointments, eq(appointments.id, formSubmissions.appointmentId))
          .where(
            and(
              eq(formSubmissions.tenantId, tenantId),
              inArray(formSubmissions.clientId, clientIds),
            ),
          )
          .all()
      ).map((r) => ({ ...r, visitStartsAt: r.visitStartsAt ?? null, voided: r.voidedAt !== null }));

type VisitLike = { id: string; startsAt: number; serviceId: string; branchId: string | null };

const visitOf = (a: Appointment): VisitLike => ({
  id: a.id,
  startsAt: Date.parse(a.startsAt),
  serviceId: a.service.id,
  branchId: a.branch?.id ?? null,
});

const summarise = (
  forms: readonly ActiveForm[],
  past: Awaited<ReturnType<typeof pastSubmissions>>,
  visit: VisitLike,
): FormsSummary => {
  let required = 0;
  let done = 0;
  for (const form of forms) {
    if (!formAppliesTo(form, visit) || !formNeedsAnswer(form)) continue;
    required += 1;
    if (coveringSubmission(form, visit, past)) done += 1;
  }
  return { required, done };
};

/** How many forms a booking needs and how many are done. Reads no answers. */
export const formsSummary = async (
  db: Database,
  tenantId: string,
  appointment: Appointment,
): Promise<FormsSummary> => {
  const forms = await activeForms(db, tenantId);
  if (forms.length === 0) return { required: 0, done: 0 };
  const past = await pastSubmissions(db, tenantId, [appointment.client.id]);
  return summarise(forms, past, visitOf(appointment));
};

/** Forms status for several bookings at once, for the Today page. */
export const formsStatus = async (
  db: Database,
  tenantId: string,
  appointmentIds: string[],
): Promise<Record<string, FormsSummary>> => {
  if (appointmentIds.length === 0) return {};
  const forms = await activeForms(db, tenantId);
  const visits = await db
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      serviceId: appointments.serviceId,
      branchId: appointments.branchId,
      clientId: appointments.clientId,
    })
    .from(appointments)
    .where(and(eq(appointments.tenantId, tenantId), inArray(appointments.id, appointmentIds)))
    .all();
  const past = forms.length
    ? await pastSubmissions(db, tenantId, [...new Set(visits.map((v) => v.clientId))])
    : [];
  return Object.fromEntries(
    visits.map((v) => [
      v.id,
      summarise(
        forms,
        past.filter((p) => p.clientId === v.clientId),
        v,
      ),
    ]),
  );
};

const VISIT_DONE = ['completed', 'cancelled', 'no_show'];

/** The forms a client sees on their booking, with what is done. */
export const formsForBooking = async (
  db: Database,
  tenantId: string,
  appointment: Appointment,
): Promise<BookingForms> => {
  const [forms, past] = await Promise.all([
    activeForms(db, tenantId),
    pastSubmissions(db, tenantId, [appointment.client.id]),
  ]);
  const visit = visitOf(appointment);
  const order = { medical: 0, consent: 1, preparation: 2, aftercare: 3 } as const;
  const list: ClientForm[] = forms
    .filter((f) => formAppliesTo(f, visit))
    .map((f) => {
      const needsAnswer = formNeedsAnswer(f);
      const covered = coveringSubmission(f, visit, past);
      return {
        ...f.content,
        templateId: f.id,
        versionId: f.versionId,
        version: f.version,
        needsAnswer,
        status: covered ? 'done' : needsAnswer ? 'todo' : 'read',
        submittedAt: covered ? iso(covered.submission.submittedAt) : null,
        validUntil: covered?.validUntil ? iso(covered.validUntil) : null,
      } satisfies ClientForm;
    })
    .sort((a, b) => order[a.kind] - order[b.kind]);
  return {
    forms: list,
    prefill: {
      name: appointment.client.name,
      email: appointment.client.email,
      phone: appointment.client.phone,
    },
    open: !VISIT_DONE.includes(appointment.status),
  };
};

const sha256 = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

/** Keeps only answers to questions on the form, trimmed. */
const cleanAnswers = (content: FormContent, answers: FormAnswers): FormAnswers => {
  const out: FormAnswers = {};
  for (const f of content.fields) {
    const a = answers[f.id];
    if (!a) continue;
    out[f.id] = {
      value: typeof a.value === 'string' ? a.value.trim() : a.value,
      details: f.type === 'yes_no' && a.details?.trim() ? a.details.trim() : null,
    };
  }
  return out;
};

/** The client fills in and signs a form from their booking link. */
export const submitForm = async (
  db: Database,
  key: string,
  tenantId: string,
  appointment: Appointment,
  templateId: string,
  input: { versionId: string; answers: FormAnswers; signerName: string; signature: string | null },
  evidence: { ip: string | null; userAgent: string | null },
): Promise<BookingForms> => {
  if (VISIT_DONE.includes(appointment.status)) {
    throw new AppError('TOO_LATE_TO_CHANGE', 'This visit is over, so its forms are closed');
  }
  const form = (await activeForms(db, tenantId)).find((f) => f.id === templateId);
  const visit = visitOf(appointment);
  if (!form || !formAppliesTo(form, visit)) throw notFound('Form');
  if (form.versionId !== input.versionId) {
    throw new AppError(
      'FORM_CHANGED',
      'This form was updated a moment ago. Please read it again before signing.',
    );
  }
  const answers = cleanAnswers(form.content, input.answers);
  const problems = checkFormAnswers(form.content.fields, answers);
  const first = Object.values(problems)[0];
  if (first) throw new AppError('VALIDATION_FAILED', first);
  if (form.content.signature && !input.signature) {
    throw new AppError('VALIDATION_FAILED', 'Please sign in the box');
  }
  const signature = form.content.signature ? input.signature : null;
  const submittedAt = Date.now();
  const fingerprint = await sha256(
    JSON.stringify({
      form: form.versionId,
      content: form.content,
      appointmentId: appointment.id,
      signerName: input.signerName,
      answers,
      signature,
      submittedAt,
    }),
  );
  const id = newId();
  await db.batch([
    db.insert(formSubmissions).values({
      id,
      tenantId,
      clientId: appointment.client.id,
      templateId: form.id,
      versionId: form.versionId,
      version: form.version,
      kind: form.content.kind,
      title: form.content.title,
      appointmentId: appointment.id,
      branchId: appointment.branch?.id ?? null,
      signerName: input.signerName,
      answersEncrypted: await encryptJson(answers, key),
      signatureEncrypted: signature ? await encryptSecret(signature, key) : null,
      via: 'client',
      ip: evidence.ip,
      userAgent: evidence.userAgent?.slice(0, 300) ?? null,
      fingerprint,
      submittedAt,
    }),
    // The client is not a team member, so the audit line has no actor.
    db.insert(auditLogs).values({
      id: newId(),
      tenantId,
      actorUserId: null,
      action: 'forms.signed',
      entity: 'form_submission',
      entityId: id,
      ip: evidence.ip,
      note: `${form.content.title} v${form.version}, signed by the client from their booking link`,
    }),
  ]);
  return formsForBooking(db, tenantId, appointment);
};

/* -------------------------------------------------------------------------- */
/* Signed forms, for the clinic                                               */
/* -------------------------------------------------------------------------- */

type SubmissionRow = typeof formSubmissions.$inferSelect;

const summaryOf = (row: SubmissionRow, minVersion: Map<string, number>): FormSubmissionSummary => ({
  id: row.id,
  templateId: row.templateId,
  kind: row.kind as FormSubmissionSummary['kind'],
  title: row.title,
  version: row.version,
  appointmentId: row.appointmentId,
  branchId: row.branchId,
  signerName: row.signerName,
  signed: row.signatureEncrypted !== null,
  submittedAt: iso(row.submittedAt),
  via: row.via,
  voided:
    row.voidedAt !== null
      ? {
          at: iso(row.voidedAt),
          by: row.voidedByName ?? 'Team member',
          reason: row.voidReason ?? '',
        }
      : null,
  current: row.version >= (minVersion.get(row.templateId) ?? 1),
});

const minVersions = async (db: Database, tenantId: string) =>
  new Map(
    (
      await db
        .select({ id: formTemplates.id, min: formTemplates.minVersion })
        .from(formTemplates)
        .where(eq(formTemplates.tenantId, tenantId))
        .all()
    ).map((r) => [r.id, r.min]),
  );

/** A patient's signed forms, newest first, without opening the answers. */
export const listPatientForms = async (
  db: Database,
  tenantId: string,
  clientId: string,
): Promise<FormSubmissionSummary[]> => {
  if (!(await findClient(db, tenantId, clientId))) throw notFound('Patient');
  const [rows, mins] = await Promise.all([
    db
      .select()
      .from(formSubmissions)
      .where(and(eq(formSubmissions.tenantId, tenantId), eq(formSubmissions.clientId, clientId)))
      .orderBy(desc(formSubmissions.submittedAt))
      .all(),
    minVersions(db, tenantId),
  ]);
  return rows.map((r) => summaryOf(r, mins));
};

/** One signed form with the exact wording the client read, their answers and signature. */
export const loadSubmission = async (
  db: Database,
  key: string,
  tenantId: string,
  id: string,
): Promise<FormSubmission> => {
  const found = await db
    .select({ row: formSubmissions, content: formVersions.content })
    .from(formSubmissions)
    .innerJoin(formVersions, eq(formVersions.id, formSubmissions.versionId))
    .where(and(eq(formSubmissions.tenantId, tenantId), eq(formSubmissions.id, id)))
    .get();
  if (!found) throw notFound('Form');
  const { row } = found;
  const [client, visit, mins] = await Promise.all([
    findClient(db, tenantId, row.clientId),
    row.appointmentId
      ? db
          .select({
            startsAt: appointments.startsAt,
            serviceName: services.name,
            staffName: staff.displayName,
          })
          .from(appointments)
          .innerJoin(services, eq(services.id, appointments.serviceId))
          .innerJoin(staff, eq(staff.id, appointments.staffId))
          .where(eq(appointments.id, row.appointmentId))
          .get()
      : Promise.resolve(undefined),
    minVersions(db, tenantId),
  ]);
  if (!client) throw notFound('Patient');
  return {
    ...summaryOf(row, mins),
    content: contentOf(found.content),
    answers: await decryptJson<FormAnswers>(row.answersEncrypted, key),
    signature: row.signatureEncrypted ? await decryptSecret(row.signatureEncrypted, key) : null,
    client: { id: client.id, name: client.name, phone: client.phone, email: client.email },
    visit: visit
      ? {
          startsAt: iso(visit.startsAt),
          serviceName: visit.serviceName,
          staffName: visit.staffName,
        }
      : null,
    evidence: { ip: row.ip, userAgent: row.userAgent, fingerprint: row.fingerprint },
  };
};

/** Marks a signed form as no longer valid. It stays in the record with who did it and why. */
export const voidSubmission = async (
  db: Database,
  actor: AuthContext,
  id: string,
  reason: string,
): Promise<void> => {
  const row = await db
    .select({ id: formSubmissions.id, voidedAt: formSubmissions.voidedAt })
    .from(formSubmissions)
    .where(and(eq(formSubmissions.tenantId, actor.tenantId), eq(formSubmissions.id, id)))
    .get();
  if (!row) throw notFound('Form');
  if (row.voidedAt !== null) throw new AppError('ALREADY_DONE', 'This form was already voided');
  const user = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, actor.userId))
    .get();
  await db.batch([
    db
      .update(formSubmissions)
      .set({
        voidedAt: Date.now(),
        voidedByUserId: actor.impersonatorId ? null : actor.userId,
        voidedByName: user?.name ?? 'Team member',
        voidReason: reason,
      })
      .where(eq(formSubmissions.id, id)),
    auditRecord(db, actor, 'forms.voided', 'form_submission', id, reason),
  ]);
};

/** Loads a booking for the team, checking it is this business's. */
export const teamAppointment = async (db: Database, tenantId: string, id: string) => {
  const appointment = await findAppointment(db, tenantId, id);
  if (!appointment) throw notFound('Booking');
  return appointment;
};
