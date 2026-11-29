import { z } from 'zod';
import { idSchema } from './common';

/** Business reports for the owner and managers. Days are the business's own calendar days. */

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-01');

export const reportQuerySchema = z.object({ from: localDate, to: localDate });
export type ReportQuery = z.infer<typeof reportQuerySchema>;

/** The longest range one report covers. */
export const MAX_REPORT_DAYS = 366;

const money = z.number().int();
const count = z.number().int().nonnegative();

export const reportSchema = z.object({
  from: localDate,
  to: localDate,
  currency: z.string(),
  totals: z.object({
    /** Visits that are booked, checked in or done (not cancelled, missed or waiting for payment). */
    bookings: count,
    completed: count,
    cancelled: count,
    noShows: count,
    /** Share of finished visits that were missed, 0 to 100. Null when there are none yet. */
    noShowRate: z.number().nullable(),
    /** Money from visits that took place (checked in or completed). */
    earnedMinor: money,
    /** Money from confirmed visits still to come. */
    upcomingMinor: money,
    discountsMinor: money,
    /** Bookings made by clients on their own, 0 to 100. Null when there are none. */
    onlineShare: z.number().nullable(),
    newClients: count,
  }),
  daily: z.array(z.object({ date: localDate, bookings: count, revenueMinor: money })),
  services: z.array(
    z.object({ serviceId: idSchema, name: z.string(), bookings: count, revenueMinor: money }),
  ),
  team: z.array(
    z.object({ staffId: idSchema, name: z.string(), bookings: count, revenueMinor: money }),
  ),
  promos: z.array(z.object({ code: z.string(), uses: count, discountMinor: money })),
});
export type Report = z.infer<typeof reportSchema>;
