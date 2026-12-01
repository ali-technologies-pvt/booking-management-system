import { z } from 'zod';
import { roleSchema } from './auth';
import { emailSchema, idSchema, instantSchema } from './common';

/** Someone who can sign in to the Business Portal, and the bookable person they are, if any. */
export const teamLoginSchema = z.object({
  userId: idSchema,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  /** The team member (calendar column) this login belongs to. Practitioners see only theirs. */
  staffId: idSchema.nullable(),
  /** Branches this login can see. Null means every branch (owners always see every branch). */
  branchIds: z.array(idSchema).nullable().default(null),
  lastLoginAt: instantSchema.nullable(),
  joinedAt: instantSchema,
});
export type TeamLogin = z.infer<typeof teamLoginSchema>;

export const addTeamLoginInputSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: emailSchema,
    role: roleSchema,
    staffId: idSchema.nullable().default(null),
    branchIds: z.array(idSchema).min(1, 'Pick at least one branch').nullable().default(null),
  })
  .refine((v) => v.role !== 'practitioner' || v.staffId !== null, {
    message: 'Choose which team member this login is for',
    path: ['staffId'],
  });
export type AddTeamLoginInput = z.infer<typeof addTeamLoginInputSchema>;

export const updateTeamLoginInputSchema = z.object({
  role: roleSchema.optional(),
  staffId: idSchema.nullable().optional(),
  branchIds: z.array(idSchema).min(1, 'Pick at least one branch').nullable().optional(),
});
export type UpdateTeamLoginInput = z.infer<typeof updateTeamLoginInputSchema>;

/** Shown once, so the owner can pass it on. Null when the person already had a password. */
export const teamLoginCreatedSchema = z.object({
  login: teamLoginSchema,
  temporaryPassword: z.string().nullable(),
});
export type TeamLoginCreated = z.infer<typeof teamLoginCreatedSchema>;

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8, 'Use at least 8 characters').max(200),
});
export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;
