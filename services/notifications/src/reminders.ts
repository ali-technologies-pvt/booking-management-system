import { and, eq, gte, lt } from 'drizzle-orm';
import type { NotificationJob } from '@platform/contracts';
import { appointmentEvents, appointments, payments, type Database } from '@platform/db';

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

/** Unpaid card bookings give their time back this long after they were made... */
export const UNPAID_GRACE_MS = 35 * MINUTE;

/**
 * Cancels card bookings nobody paid for, so an abandoned checkout does not block a time slot.
 * A booking whose payment page is still open (made in the last grace period) is left alone:
 * the client may be typing their card right now. Returns how many were released.
 */
export const releaseUnpaidBookings = async (db: Database, nowMs: number): Promise<number> => {
  const cutoff = nowMs - UNPAID_GRACE_MS;
  const stale = await db
    .select({ id: appointments.id, tenantId: appointments.tenantId })
    .from(appointments)
    .where(
      and(
        eq(appointments.status, 'pending_payment'),
        eq(appointments.paymentMethod, 'card'),
        lt(appointments.createdAt, cutoff),
      ),
    )
    .all();

  let released = 0;
  for (const row of stale) {
    const open = await db
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          eq(payments.appointmentId, row.id),
          eq(payments.status, 'pending'),
          gte(payments.createdAt, cutoff),
        ),
      )
      .get();
    if (open) continue;
    await db.batch([
      db
        .update(appointments)
        .set({ status: 'cancelled', updatedAt: nowMs })
        .where(and(eq(appointments.id, row.id), eq(appointments.status, 'pending_payment'))),
      db.insert(appointmentEvents).values({
        id: `${row.id}:unpaid:${nowMs}`,
        tenantId: row.tenantId,
        appointmentId: row.id,
        type: 'status_changed',
        actorUserId: null,
        data: { from: 'pending_payment', to: 'cancelled', reason: 'payment_timeout' },
      }),
    ]);
    released += 1;
  }
  return released;
};
