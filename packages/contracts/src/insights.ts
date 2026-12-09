import { z } from 'zod';
import { idSchema } from './common';

/**
 * The owner's "how are we doing" numbers on the dashboard: this month against last month,
 * how full the week ahead is, the busiest times, who the best clients are, and a few ideas
 * to act on. Days and hours are the business's own.
 */

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const compare = z.object({ current: z.number().int(), previous: z.number().int() });

export const insightTipSchema = z.object({
  kind: z.enum(['win_back', 'fill_week', 'quiet_time', 'no_shows', 'go_online', 'new_clients']),
  title: z.string(),
  body: z.string(),
  action: z.object({ label: z.string(), to: z.string() }),
});
export type InsightTip = z.infer<typeof insightTipSchema>;

export const insightsSchema = z.object({
  currency: z.string(),
  /** Month so far, compared with the same number of days last month. */
  month: z.object({
    from: localDate,
    to: localDate,
    earnedMinor: compare,
    visits: compare,
    newClients: compare,
    averageMinor: compare,
  }),
  /** The next 7 days: minutes booked against minutes the team works. */
  weekAhead: z.object({
    bookedMinutes: z.number().int(),
    openMinutes: z.number().int(),
    /** 0 to 100, null when nobody works that week. */
    fill: z.number().nullable(),
    days: z.array(
      z.object({
        date: localDate,
        bookedMinutes: z.number().int(),
        openMinutes: z.number().int(),
      }),
    ),
    staff: z.array(z.object({ staffId: idSchema, name: z.string(), fill: z.number().nullable() })),
  }),
  /** Visits in the last 90 days by weekday (0 = Sunday) and starting hour. */
  heatmap: z.array(
    z.object({ weekday: z.number().int(), hour: z.number().int(), visits: z.number().int() }),
  ),
  clients: z.object({
    /** Share of the last 90 days' visits from clients who had been before, 0 to 100. */
    returningShare: z.number().nullable(),
    top: z.array(
      z.object({
        clientId: idSchema,
        name: z.string(),
        visits: z.number().int(),
        spentMinor: z.number().int(),
        lastVisit: localDate,
      }),
    ),
    /** Clients whose last visit was 60 to 365 days ago. */
    dueBack: z.number().int(),
    /** Of those, how many agreed to offers (and can get a campaign). */
    dueBackReachable: z.number().int(),
  }),
  tips: z.array(insightTipSchema),
});
export type Insights = z.infer<typeof insightsSchema>;
