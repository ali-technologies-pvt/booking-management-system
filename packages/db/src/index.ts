import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export { schema };
export * from './schema';

/** Creates a typed Drizzle client for a D1 binding. */
export const createDb = (d1: D1Database) => drizzle(d1, { schema });
export type Database = ReturnType<typeof createDb>;
export * from './audience';
export * from './email-suppressions';
