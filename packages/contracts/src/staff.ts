import { z } from 'zod';
import { idSchema, instantSchema } from './common';

/** Minutes after local midnight, so 9:30 AM is 570. */
const minuteOfDay = z
  .number()
  .int()
  .min(0)
  .max(24 * 60);

export const workingHoursSchema = z
  .object({
    /** 0 = Sunday ... 6 = Saturday, matching JavaScript's Date#getDay. */
    weekday: z.number().int().min(0).max(6),
    startMin: minuteOfDay,
    endMin: minuteOfDay,
  })
  .refine((h) => h.endMin > h.startMin, { message: 'End must be after start', path: ['endMin'] });
export type WorkingHours = z.infer<typeof workingHoursSchema>;

/** Hours a new team member starts with, so the business is bookable straight away: Mon to Sat, 9 to 6. */
export const defaultWorkingHours = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  startMin: 9 * 60,
  endMin: 18 * 60,
}));

export const staffInputSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  title: z.string().trim().max(80).nullable().default(null),
  bio: z.string().trim().max(1000).nullable().default(null),
  active: z.boolean().default(true),
  /** The branch this person works at. Null puts them at the main branch. */
  branchId: idSchema.nullable().default(null),
});
export type StaffInput = z.infer<typeof staffInputSchema>;

export const staffSchema = z.object({
  id: idSchema,
  displayName: z.string(),
  title: z.string().nullable(),
  bio: z.string().nullable(),
  /** Profile photo as a /v1/media path, shown to clients. */
  photo: z.string().nullable().default(null),
  active: z.boolean(),
  workingHours: z.array(workingHoursSchema),
  branchId: idSchema,
});
export type Staff = z.infer<typeof staffSchema>;

export const setWorkingHoursInputSchema = z.object({
  hours: z.array(workingHoursSchema).max(7 * 4),
});
export type SetWorkingHoursInput = z.infer<typeof setWorkingHoursInputSchema>;

export const timeOffInputSchema = z
  .object({
    startsAt: instantSchema,
    endsAt: instantSchema,
    reason: z.string().trim().max(200).nullable().default(null),
  })
  .refine((t) => t.endsAt > t.startsAt, { message: 'End must be after start', path: ['endsAt'] });
export type TimeOffInput = z.infer<typeof timeOffInputSchema>;
