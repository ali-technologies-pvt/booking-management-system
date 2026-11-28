import { blockedInterval, contains, MINUTE_MS, overlapsAny, type Interval } from './interval';
import { localToUtc, weekdayOf } from './timezone';

export interface WeeklyHours {
  weekday: number;
  startMin: number;
  endMin: number;
}

export interface ServiceTiming {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
}

export interface StaffDay {
  staffId: string;
  /** The staff member's weekly pattern; only rows for the requested weekday are used. */
  weeklyHours: readonly WeeklyHours[];
  /** Everything already blocking this person: bookings, holds and time off. */
  busy: readonly Interval[];
}

export interface SlotQuery {
  /** Calendar date in the branch timezone, e.g. 2026-11-28. */
  date: string;
  timeZone: string;
  service: ServiceTiming;
  staff: readonly StaffDay[];
  /** Grid the start times snap to, in minutes. 15 gives 9:00, 9:15, 9:30 ... */
  stepMin?: number;
  /** Current time; slots that start sooner than `minNoticeMin` from now are hidden. */
  nowMs: number;
  minNoticeMin?: number;
}

export interface FreeSlot {
  staffId: string;
  startsAt: number;
  endsAt: number;
}

/**
 * Lists every bookable start time for a service on one day.
 *
 * A start time is offered when:
 *  1. the service itself fits completely inside one of the staff member's working blocks,
 *  2. the service plus its buffers does not overlap anything already on their calendar,
 *  3. it starts at least `minNoticeMin` minutes from now.
 *
 * Results are sorted by time, then by staff, so the booking page can show them directly.
 */
export const findFreeSlots = (query: SlotQuery): FreeSlot[] => {
  const stepMin = query.stepMin ?? 15;
  const earliestStart = query.nowMs + (query.minNoticeMin ?? 0) * MINUTE_MS;
  const weekday = weekdayOf(query.date);
  const { durationMin, bufferBeforeMin, bufferAfterMin } = query.service;
  const slots: FreeSlot[] = [];

  for (const staff of query.staff) {
    for (const block of staff.weeklyHours) {
      if (block.weekday !== weekday) continue;

      const workingBlock: Interval = {
        start: localToUtc(query.date, block.startMin, query.timeZone),
        end: localToUtc(query.date, block.endMin, query.timeZone),
      };

      for (let minute = block.startMin; minute + durationMin <= block.endMin; minute += stepMin) {
        const startsAt = localToUtc(query.date, minute, query.timeZone);
        const endsAt = startsAt + durationMin * MINUTE_MS;

        if (startsAt < earliestStart) continue;
        if (!contains(workingBlock, { start: startsAt, end: endsAt })) continue;

        const blocked = blockedInterval(startsAt, durationMin, bufferBeforeMin, bufferAfterMin);
        if (overlapsAny(blocked, staff.busy)) continue;

        slots.push({ staffId: staff.staffId, startsAt, endsAt });
      }
    }
  }

  return dedupeAndSort(slots);
};

/** A DST change can map two wall-clock minutes to the same instant; keep one of each. */
const dedupeAndSort = (slots: FreeSlot[]): FreeSlot[] => {
  const seen = new Set<string>();
  const unique = slots.filter((slot) => {
    const key = `${slot.staffId}:${slot.startsAt}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.sort((a, b) => a.startsAt - b.startsAt || a.staffId.localeCompare(b.staffId));
};

/**
 * Checks one specific start time with the same rules as `findFreeSlots`.
 * Used when a client asks to hold a slot, so the server never trusts the browser's list.
 */
export const isSlotBookable = (
  query: Omit<SlotQuery, 'staff' | 'stepMin'> & { staff: StaffDay; startsAt: number },
): boolean => {
  const { durationMin } = query.service;
  const weekday = weekdayOf(query.date);
  const endsAt = query.startsAt + durationMin * MINUTE_MS;
  const earliestStart = query.nowMs + (query.minNoticeMin ?? 0) * MINUTE_MS;
  if (query.startsAt < earliestStart) return false;

  const insideHours = query.staff.weeklyHours.some((block) => {
    if (block.weekday !== weekday) return false;
    const workingBlock: Interval = {
      start: localToUtc(query.date, block.startMin, query.timeZone),
      end: localToUtc(query.date, block.endMin, query.timeZone),
    };
    return contains(workingBlock, { start: query.startsAt, end: endsAt });
  });
  if (!insideHours) return false;

  const blocked = blockedInterval(
    query.startsAt,
    durationMin,
    query.service.bufferBeforeMin,
    query.service.bufferAfterMin,
  );
  return !overlapsAny(blocked, query.staff.busy);
};
