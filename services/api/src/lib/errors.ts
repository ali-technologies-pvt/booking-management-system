import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ErrorCode } from '@platform/contracts';

const statusByCode: Record<ErrorCode, ContentfulStatusCode> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  INVALID_CREDENTIALS: 401,
  FORBIDDEN: 403,
  TENANT_SUSPENDED: 403,
  NOT_FOUND: 404,
  TENANT_NOT_FOUND: 404,
  HOLD_NOT_FOUND: 404,
  SLUG_TAKEN: 409,
  EMAIL_TAKEN: 409,
  SLOT_TAKEN: 409,
  INVALID_STATUS_CHANGE: 409,
  TOO_LATE_TO_CHANGE: 409,
  FORM_CHANGED: 409,
  ALREADY_DONE: 409,
  HOLD_EXPIRED: 410,
  SLOT_OUTSIDE_HOURS: 422,
  PLAN_LIMIT: 402,
  SIGNUP_CLOSED: 403,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

/**
 * The only error type handlers throw on purpose. The message is safe to show to users;
 * never put secrets or stack traces in it.
 */
export class AppError extends Error {
  readonly status: ContentfulStatusCode;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.status = statusByCode[code];
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} not found`);
