import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  addClinicalNoteInputSchema,
  addPrescriptionInputSchema,
  idSchema,
  imageTypes,
  letterheadTypes,
  MAX_IMAGE_BYTES,
  MAX_LETTERHEAD_BYTES,
  updatePrescriptionDesignInputSchema,
} from '@platform/contracts';
import { prescriptionDesigns, recordPhotos } from '@platform/db';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse, readJson } from '../../lib/validate';
import { findClient, searchClients } from '../clients/clients.repository';
import {
  addNote,
  addPhotoRow,
  addPrescription,
  auditRecord,
  loadDesign,
  loadPatientRecord,
  saveDesign,
} from './records.service';

/** Private files never live under a key the public /v1/media route will serve. */
export const PRIVATE_PREFIX = 'private/';

const readUpload = async (
  request: Request,
  types: readonly string[],
  maxBytes: number,
  what: string,
) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get('file') as unknown as (Blob & { name?: string }) | string | null;
  if (!form || !file || typeof file === 'string') {
    throw new AppError('VALIDATION_FAILED', `Choose a ${what} to upload`);
  }
  if (!types.includes(file.type)) {
    throw new AppError('VALIDATION_FAILED', `This type of file cannot be used as a ${what}`);
  }
  if (file.size > maxBytes) {
    throw new AppError('VALIDATION_FAILED', `The ${what} can be up to 5 MB`);
  }
  return { file, form };
};

const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

const noStore = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

/**
 * Patient records for doctors and managers: search, the full history, notes, photos taken
 * with the camera, prescriptions, and the clinic's prescription letterhead.
 */
export const recordRoutes = new Hono<AppEnv>()
  .use('/records/*', requireAuth)
  .use('/records/patients/*', requirePermission('viewRecords'))
  .use('/records/patients', requirePermission('viewRecords'))
  .use('/records/photos/*', requirePermission('viewRecords'))
  .use('/records/design', requirePermission('viewRecords'))
  .use('/records/design/*', requirePermission('viewRecords'))
  .get('/records/patients', async (c) => {
    return c.json({
      data: await searchClients(c.var.db, c.var.auth.tenantId, c.req.query('search')),
    });
  })
  .get('/records/patients/:id', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const record = await loadPatientRecord(db, c.env.ENCRYPTION_KEY, auth.tenantId, id);
    await auditRecord(db, auth, 'records.viewed', 'client', id);
    return c.json({ data: record });
  })
  .post('/records/patients/:id/notes', async (c) => {
    const input = parse(addClinicalNoteInputSchema, await readJson(c.req.raw));
    const note = await addNote(
      c.var.db,
      c.env.ENCRYPTION_KEY,
      c.var.auth,
      parse(idSchema, c.req.param('id')),
      input,
      c.var.branchId,
    );
    return c.json({ data: note }, 201);
  })
  .post('/records/patients/:id/prescriptions', async (c) => {
    const input = parse(addPrescriptionInputSchema, await readJson(c.req.raw));
    const rx = await addPrescription(
      c.var.db,
      c.env.ENCRYPTION_KEY,
      c.var.auth,
      parse(idSchema, c.req.param('id')),
      input,
      c.var.branchId,
    );
    return c.json({ data: rx }, 201);
  })
  .post('/records/patients/:id/photos', async (c) => {
    const { db, auth } = c.var;
    const clientId = parse(idSchema, c.req.param('id'));
    if (!(await findClient(db, auth.tenantId, clientId))) throw notFound('Patient');
    const { file, form } = await readUpload(c.req.raw, imageTypes, MAX_IMAGE_BYTES, 'photo');
    if (form.get('consent') !== 'yes') {
      throw new AppError('VALIDATION_FAILED', 'Confirm the patient agreed to the photo');
    }
    const rawAppointment = text(form.get('appointmentId'), 40);
    const storageKey = `${PRIVATE_PREFIX}${auth.tenantId}/records/${clientId}/${newId()}`;
    await c.env.MEDIA.put(storageKey, await file.arrayBuffer(), {
      metadata: { contentType: file.type },
    });
    const photo = await addPhotoRow(
      db,
      auth,
      {
        clientId,
        storageKey,
        caption: text(form.get('caption'), 140),
        appointmentId: rawAppointment ? parse(idSchema, rawAppointment) : null,
      },
      c.var.branchId,
    );
    return c.json({ data: photo }, 201);
  })
  .get('/records/photos/:id', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const row = await db
      .select()
      .from(recordPhotos)
      .where(and(eq(recordPhotos.tenantId, auth.tenantId), eq(recordPhotos.id, id)))
      .get();
    if (!row) throw notFound('Photo');
    const { value, metadata } = await c.env.MEDIA.getWithMetadata<{ contentType: string }>(
      row.storageKey,
      'arrayBuffer',
    );
    if (!value) throw notFound('Photo');
    return c.body(value, 200, {
      ...noStore,
      'Content-Type': metadata?.contentType ?? 'application/octet-stream',
    });
  })
  .delete('/records/photos/:id', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const row = await db
      .select()
      .from(recordPhotos)
      .where(and(eq(recordPhotos.tenantId, auth.tenantId), eq(recordPhotos.id, id)))
      .get();
    if (!row) throw notFound('Photo');
    if (row.authorUserId !== auth.userId && auth.role !== 'owner' && auth.role !== 'manager') {
      throw new AppError(
        'FORBIDDEN',
        'Only the person who took the photo or a manager can remove it',
      );
    }
    await db.batch([
      db.delete(recordPhotos).where(eq(recordPhotos.id, id)),
      auditRecord(db, auth, 'records.photo_removed', 'client', row.clientId),
    ]);
    await c.env.MEDIA.delete(row.storageKey).catch(() => undefined);
    return c.json({ data: null });
  })
  .get('/records/design', async (c) => {
    return c.json({ data: await loadDesign(c.var.db, c.var.auth.tenantId) });
  })
  .get('/records/design/letterhead', async (c) => {
    const row = await c.var.db
      .select({ key: prescriptionDesigns.letterheadKey })
      .from(prescriptionDesigns)
      .where(eq(prescriptionDesigns.tenantId, c.var.auth.tenantId))
      .get();
    if (!row?.key) throw notFound('Letterhead');
    const { value, metadata } = await c.env.MEDIA.getWithMetadata<{ contentType: string }>(
      row.key,
      'arrayBuffer',
    );
    if (!value) throw notFound('Letterhead');
    return c.body(value, 200, {
      ...noStore,
      'Content-Type': metadata?.contentType ?? 'application/octet-stream',
    });
  })
  .use('/records/design', async (c, next) =>
    c.req.method === 'GET' ? next() : requirePermission('manageRecordDesign')(c, next),
  )
  .use('/records/design/*', async (c, next) =>
    c.req.method === 'GET' ? next() : requirePermission('manageRecordDesign')(c, next),
  )
  .put('/records/design', async (c) => {
    const input = parse(updatePrescriptionDesignInputSchema, await readJson(c.req.raw));
    await saveDesign(c.var.db, c.var.auth.tenantId, input);
    return c.json({ data: await loadDesign(c.var.db, c.var.auth.tenantId) });
  })
  .post('/records/design/letterhead', async (c) => {
    const { db, auth } = c.var;
    const { file } = await readUpload(
      c.req.raw,
      letterheadTypes,
      MAX_LETTERHEAD_BYTES,
      'letterhead',
    );
    const current = await loadDesign(db, auth.tenantId);
    const previous = await db
      .select({ key: prescriptionDesigns.letterheadKey })
      .from(prescriptionDesigns)
      .where(eq(prescriptionDesigns.tenantId, auth.tenantId))
      .get();
    const key = `${PRIVATE_PREFIX}${auth.tenantId}/letterhead/${newId()}`;
    await c.env.MEDIA.put(key, await file.arrayBuffer(), { metadata: { contentType: file.type } });
    const name = (file.name ?? 'Letterhead').slice(0, 120);
    const values = {
      letterheadKey: key,
      letterheadType: file.type,
      letterheadName: name,
      letterheadAt: Date.now(),
    };
    await db
      .insert(prescriptionDesigns)
      .values({
        tenantId: auth.tenantId,
        marginTopMm: current.marginTopMm,
        marginBottomMm: current.marginBottomMm,
        marginSideMm: current.marginSideMm,
        ...values,
      })
      .onConflictDoUpdate({ target: prescriptionDesigns.tenantId, set: values });
    if (previous?.key) await c.env.MEDIA.delete(previous.key).catch(() => undefined);
    return c.json({ data: await loadDesign(db, auth.tenantId) });
  })
  .delete('/records/design/letterhead', async (c) => {
    const { db, auth } = c.var;
    const row = await db
      .select({ key: prescriptionDesigns.letterheadKey })
      .from(prescriptionDesigns)
      .where(eq(prescriptionDesigns.tenantId, auth.tenantId))
      .get();
    await db
      .update(prescriptionDesigns)
      .set({ letterheadKey: null, letterheadType: null, letterheadName: null, letterheadAt: null })
      .where(eq(prescriptionDesigns.tenantId, auth.tenantId));
    if (row?.key) await c.env.MEDIA.delete(row.key).catch(() => undefined);
    return c.json({ data: await loadDesign(db, auth.tenantId) });
  });
