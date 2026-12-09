import { z } from 'zod';
import { appointmentSchema, clientListItemSchema } from './booking';
import { idSchema, instantSchema, localDateSchema } from './common';

/*
 * Patient records: clinical notes, photos and prescriptions kept against a client. Only roles
 * with `viewRecords` can read them, every read and change is written to the audit log, notes
 * and prescriptions are encrypted at rest, and photos are never served from the public media
 * route.
 */

export const clinicalNoteSchema = z.object({
  id: idSchema,
  appointmentId: idSchema.nullable(),
  /** The branch where it was written; the record itself is shared by every branch. */
  branchId: idSchema.nullable().default(null),
  body: z.string(),
  authorName: z.string(),
  createdAt: instantSchema,
});
export type ClinicalNote = z.infer<typeof clinicalNoteSchema>;

export const addClinicalNoteInputSchema = z.object({
  body: z.string().trim().min(1, 'Write a note first').max(5000),
  appointmentId: idSchema.nullable().default(null),
});
export type AddClinicalNoteInput = z.infer<typeof addClinicalNoteInputSchema>;

export const recordPhotoSchema = z.object({
  id: idSchema,
  appointmentId: idSchema.nullable(),
  branchId: idSchema.nullable().default(null),
  caption: z.string().nullable(),
  authorName: z.string(),
  takenAt: instantSchema,
});
export type RecordPhoto = z.infer<typeof recordPhotoSchema>;

export const prescriptionItemSchema = z.object({
  medicine: z.string().trim().min(1, 'Name the medicine').max(120),
  dose: z.string().trim().max(60).default(''),
  frequency: z.string().trim().max(60).default(''),
  duration: z.string().trim().max(60).default(''),
  notes: z.string().trim().max(200).default(''),
});
export type PrescriptionItem = z.infer<typeof prescriptionItemSchema>;

export const prescriptionSchema = z.object({
  id: idSchema,
  appointmentId: idSchema.nullable(),
  branchId: idSchema.nullable().default(null),
  items: z.array(prescriptionItemSchema),
  advice: z.string().nullable(),
  followUpOn: localDateSchema.nullable(),
  prescriberName: z.string(),
  prescriberTitle: z.string().nullable(),
  createdAt: instantSchema,
});
export type Prescription = z.infer<typeof prescriptionSchema>;

export const addPrescriptionInputSchema = z.object({
  items: z.array(prescriptionItemSchema).min(1, 'Add at least one medicine').max(20),
  advice: z.string().trim().max(2000).nullable().default(null),
  followUpOn: localDateSchema.nullable().default(null),
  appointmentId: idSchema.nullable().default(null),
});
export type AddPrescriptionInput = z.infer<typeof addPrescriptionInputSchema>;

/** Everything a doctor sees when they open a patient. */
export const patientRecordSchema = z.object({
  patient: clientListItemSchema,
  appointments: z.array(appointmentSchema),
  notes: z.array(clinicalNoteSchema),
  photos: z.array(recordPhotoSchema),
  prescriptions: z.array(prescriptionSchema),
});
export type PatientRecord = z.infer<typeof patientRecordSchema>;

/** Letterheads can be a PDF (first page is used) or a picture of the page. */
export const letterheadTypes = ['application/pdf', 'image/png', 'image/jpeg'] as const;
export const MAX_LETTERHEAD_BYTES = 5 * 1024 * 1024;

/** How prescriptions are printed: the built-in template, or on the clinic's own letterhead. */
export const prescriptionDesignSchema = z.object({
  letterhead: z
    .object({ type: z.enum(letterheadTypes), name: z.string(), uploadedAt: instantSchema })
    .nullable(),
  /** Space kept clear of the letterhead's own header and footer, in millimetres. */
  marginTopMm: z.number().int().min(0).max(150),
  marginBottomMm: z.number().int().min(0).max(150),
  marginSideMm: z.number().int().min(5).max(60),
  /** Shown under the doctor's name on the built-in template, e.g. a registration number. */
  doctorLine: z.string().nullable(),
  footer: z.string().nullable(),
});
export type PrescriptionDesign = z.infer<typeof prescriptionDesignSchema>;

export const updatePrescriptionDesignInputSchema = prescriptionDesignSchema
  .omit({ letterhead: true })
  .extend({
    doctorLine: z.string().trim().max(120).nullable().default(null),
    footer: z.string().trim().max(240).nullable().default(null),
  });
export type UpdatePrescriptionDesignInput = z.infer<typeof updatePrescriptionDesignInputSchema>;

export const defaultPrescriptionDesign: PrescriptionDesign = {
  letterhead: null,
  marginTopMm: 45,
  marginBottomMm: 25,
  marginSideMm: 18,
  doctorLine: null,
  footer: null,
};
