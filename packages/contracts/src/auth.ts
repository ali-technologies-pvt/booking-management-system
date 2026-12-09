import { z } from 'zod';
import { emailSchema, idSchema, phoneSchema } from './common';

export const roleSchema = z.enum(['owner', 'manager', 'receptionist', 'practitioner']);
export type Role = z.infer<typeof roleSchema>;

/** Which roles may do what. Kept here so the dashboard can hide buttons the API would refuse. */
export const permissions = {
  manageSettings: ['owner'],
  manageCatalog: ['owner', 'manager'],
  manageStaff: ['owner', 'manager'],
  manageBookings: ['owner', 'manager', 'receptionist'],
  viewOwnBookings: ['owner', 'manager', 'receptionist', 'practitioner'],
  /** Check in, complete or mark a no-show on visits; practitioners only on their own. */
  updateOwnBookings: ['owner', 'manager', 'receptionist', 'practitioner'],
  /** Give team members their own login and choose what they can see. */
  manageLogins: ['owner', 'manager'],
  viewReports: ['owner', 'manager'],
  /** Patient records: notes, photos and prescriptions. Reception books visits but cannot read them. */
  viewRecords: ['owner', 'manager', 'practitioner'],
  /** Add branches and change their address, hours, tax and senders. */
  manageBranches: ['owner', 'manager'],
  /** Choose the prescription letterhead and layout. */
  manageRecordDesign: ['owner', 'manager'],
  /** Write consent, medical, preparation and aftercare forms and choose who fills them in. */
  manageForms: ['owner', 'manager'],
  /** See whether a booking's forms are done and send the form link. Answers need viewRecords. */
  viewFormStatus: ['owner', 'manager', 'receptionist', 'practitioner'],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof permissions;

export const can = (role: Role, permission: Permission): boolean =>
  (permissions[permission] as readonly Role[]).includes(role);

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
  tenantSlug: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const sessionSchema = z.object({
  accessToken: z.string(),
  expiresAt: z.iso.datetime(),
  user: z.object({
    id: idSchema,
    name: z.string(),
    email: emailSchema,
    role: roleSchema,
    /** The calendar column this person works in, if they see clients themselves. */
    staffId: idSchema.nullable().default(null),
    /** Branches this person may see. Null means every branch. */
    branchIds: z.array(idSchema).nullable().default(null),
  }),
  tenant: z.object({
    id: idSchema,
    slug: z.string(),
    name: z.string(),
  }),
});
export type Session = z.infer<typeof sessionSchema>;

/** What a team member can change about themselves. */
export const updateMyProfileInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema.nullable().default(null),
});
export type UpdateMyProfileInput = z.infer<typeof updateMyProfileInputSchema>;
