import { z } from 'zod';

/**
 * Every error the API can return has a stable code. Frontends switch on the code,
 * never on the message, so messages can be reworded or translated freely.
 */
export const errorCodes = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'TENANT_NOT_FOUND',
  'TENANT_SUSPENDED',
  'SLUG_TAKEN',
  'EMAIL_TAKEN',
  'INVALID_CREDENTIALS',
  'SLOT_TAKEN',
  'SLOT_OUTSIDE_HOURS',
  'HOLD_EXPIRED',
  'HOLD_NOT_FOUND',
  'INVALID_STATUS_CHANGE',
  'TOO_LATE_TO_CHANGE',
  'FORM_CHANGED',
  'ALREADY_DONE',
  'PLAN_LIMIT',
  'SIGNUP_CLOSED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export const errorCodeSchema = z.enum(errorCodes);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

/** Wraps a payload schema in the standard success envelope: { data: ... }. */
export const envelope = <T extends z.ZodType>(data: T) => z.object({ data });
