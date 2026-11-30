import { z } from 'zod';
import { emailSchema, phoneSchema } from './common';

/** A client's own account on one business's booking site. */

const passwordSchema = z.string().min(8, 'Use at least 8 characters').max(200);

export const customerSignupInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  marketingConsent: z.boolean().default(false),
});
export type CustomerSignupInput = z.infer<typeof customerSignupInputSchema>;

export const customerLoginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});
export type CustomerLoginInput = z.infer<typeof customerLoginInputSchema>;

export const forgotPasswordInputSchema = z.object({ email: emailSchema });
export const resetPasswordInputSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
export const verifyEmailInputSchema = z.object({ token: z.string().min(20).max(200) });

export const updateCustomerInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneSchema,
});
export type UpdateCustomerInput = z.infer<typeof updateCustomerInputSchema>;

export const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  photo: z.string().nullable().default(null),
  emailVerified: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type Customer = z.infer<typeof customerSchema>;

export const customerSessionSchema = z.object({
  accessToken: z.string(),
  expiresAt: z.iso.datetime(),
  customer: customerSchema,
});
export type CustomerSession = z.infer<typeof customerSessionSchema>;

/** What the business sees about the online accounts its clients made. */
export const customerAccountRowSchema = customerSchema.extend({
  lastLoginAt: z.iso.datetime().nullable(),
  bookings: z.number().int(),
  lastBookingAt: z.iso.datetime().nullable(),
});
export type CustomerAccountRow = z.infer<typeof customerAccountRowSchema>;

export const customerAccountsOverviewSchema = z.object({
  total: z.number().int(),
  verified: z.number().int(),
  /** Signed in or booked in the last 30 days. */
  active: z.number().int(),
  newThisMonth: z.number().int(),
  accounts: z.array(customerAccountRowSchema),
});
export type CustomerAccountsOverview = z.infer<typeof customerAccountsOverviewSchema>;
