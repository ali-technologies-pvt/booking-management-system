import { createMiddleware } from 'hono/factory';
import { createDb } from '@platform/db';
import type { AppEnv } from '../env';

/**
 * Runs first on every request: gives it an id (returned in the `X-Request-Id` header and
 * written to every log line) and a database client.
 */
export const requestContext = createMiddleware<AppEnv>(async (c, next) => {
  const requestId = c.req.header('X-Request-Id') ?? crypto.randomUUID();
  c.set('requestId', requestId);
  c.set('db', createDb(c.env.DB));
  await next();
  c.header('X-Request-Id', requestId);
});
