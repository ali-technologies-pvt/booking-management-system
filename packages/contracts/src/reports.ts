import { z } from 'zod';
import { idSchema } from './common';

/** Business reports for the owner and managers. Days are the business's own calendar days. */

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-01');

export const reportQuerySchema = z.object({ from: localDate, to: localDate });

/** One branch's numbers, always in that branch's own currency. */
export const branchReportSchema = z.object({
  branchId: idSchema,
  name: z.string(),
  currency: z.string(),
  bookings: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  noShows: z.number().int().nonnegative(),
  earnedMinor: z.number().int(),
  upcomingMinor: z.number().int(),
  /** Tax inside (or on top of) the money earned, from the branch's tax rate. */
  taxMinor: z.number().int(),
  taxName: z.string().nullable(),
});
export type BranchReport = z.infer<typeof branchReportSchema>;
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
  /** Side by side per branch (one row when a single branch is picked). */
  branches: z.array(branchReportSchema).default([]),
  /**
   * True when some branches charge in another currency. Money in the totals, days, services and
   * team is then only this report's currency; each branch's own money is in `branches`.
   */
  mixedCurrency: z.boolean().default(false),
});
export type Report = z.infer<typeof reportSchema>;
