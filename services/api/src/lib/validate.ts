import type { z } from 'zod';
import { AppError } from './errors';

/** Parses untrusted input. On failure throws VALIDATION_FAILED with field-level messages. */
export const parse = <S extends z.ZodType>(schema: S, input: unknown): z.output<S> => {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  throw new AppError('VALIDATION_FAILED', 'Some fields need attention', { fields });
};

/** Reads a JSON body, treating malformed JSON as a validation error rather than a crash. */
export const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json();
  } catch {
    throw new AppError('VALIDATION_FAILED', 'Request body must be valid JSON');
  }
};
