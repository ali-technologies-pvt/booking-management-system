import { and, eq, gte, lt } from 'drizzle-orm';
import type { NotificationJob } from '@platform/contracts';
import { appointments, type Database } from '@platform/db';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The cron runs every 15 minutes, so each run looks at the next 15-minute window. */
export const CRON_WINDOW_MS = 15 * MINUTE;

const REMINDERS = [
  { reminder: '24h', leadMs: 24 * HOUR },
  { reminder: '2h', leadMs: 2 * HOUR },
] as const;

/**
 * Finds confirmed bookings whose reminder time falls in this run's window and returns the
 * jobs to queue. Sending is idempotent, so an overlapping run cannot double-send.
 */
export const dueReminders = async (db: Database, nowMs: number): Promise<NotificationJob[]> => {
  const jobs: NotificationJob[] = [];
  for (const { reminder, leadMs } of REMINDERS) {
    const rows = await db
      .select({ id: appointments.id, tenantId: appointments.tenantId })
      .from(appointments)
      .where(
        and(
          eq(appointments.status, 'confirmed'),
          gte(appointments.startsAt, nowMs + leadMs),
          lt(appointments.startsAt, nowMs + leadMs + CRON_WINDOW_MS),
        ),
      )
      .all();
    for (const row of rows) {
      jobs.push({
        type: 'appointment.reminder',
        reminder,
        tenantId: row.tenantId,
        appointmentId: row.id,
      });
    }
  }
  return jobs;
};
