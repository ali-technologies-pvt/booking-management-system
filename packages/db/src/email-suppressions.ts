import { inArray } from 'drizzle-orm';
import type { Database } from './index';
import { emailSuppressions } from './schema';

// D1 allows 100 bound parameters per query.
const CHUNK = 90;

/** Which of these addresses must not be emailed (bounced or complained before), in lower case. */
export const suppressedEmails = async (db: Database, addresses: string[]): Promise<Set<string>> => {
  const wanted = [...new Set(addresses.map((a) => a.trim().toLowerCase()).filter(Boolean))];
  const found = new Set<string>();
  for (let i = 0; i < wanted.length; i += CHUNK) {
    const rows = await db
      .select({ email: emailSuppressions.email })
      .from(emailSuppressions)
      .where(inArray(emailSuppressions.email, wanted.slice(i, i + CHUNK)))
      .all();
    for (const row of rows) found.add(row.email);
  }
  return found;
};
