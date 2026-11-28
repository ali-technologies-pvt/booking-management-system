import type { ErrorHandler, NotFoundHandler } from 'hono';
import type { ApiError } from '@platform/contracts';
import type { AppEnv } from '../env';
import { AppError } from '../lib/errors';

/**
 * Turns every thrown error into the standard `{ error: { code, message } }` shape.
 * Expected errors (AppError) keep their code; anything else is logged with the request id
 * and reported to the client as a generic INTERNAL_ERROR, so internals never leak.
 */
export const handleError: ErrorHandler<AppEnv> = (error, c) => {
  if (error instanceof AppError) {
    const body: ApiError = {
      error: { code: error.code, message: error.message, details: error.details },
    };
    return c.json(body, error.status);
  }

  console.error(
    JSON.stringify({
      level: 'error',
      requestId: c.get('requestId'),
      path: c.req.path,
      message: error.message,
      stack: error.stack,
    }),
  );
  const body: ApiError = {
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong on our side. Please try again.',
    },
  };
  return c.json(body, 500);
};

export const handleNotFound: NotFoundHandler<AppEnv> = (c) => {
  const body: ApiError = {
    error: { code: 'NOT_FOUND', message: `No route for ${c.req.method} ${c.req.path}` },
  };
  return c.json(body, 404);
};
