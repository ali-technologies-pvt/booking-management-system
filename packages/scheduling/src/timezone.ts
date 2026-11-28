/**
 * Timezone helpers built only on Intl, which Cloudflare Workers and every browser ship
 * with the full IANA database. All DST rules (US, UK) come from that database; we never
 * hard-code offsets.
 */

const formatterCache = new Map<string, Intl.DateTimeFormat>();

const formatterFor = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = formatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(timeZone, formatter);
  }
  return formatter;
};

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** What a wall clock in `timeZone` shows at the given instant. */
export const localPartsAt = (instantMs: number, timeZone: string): LocalParts => {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(timeZone).formatToParts(new Date(instantMs))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year ?? 0,
    month: parts.month ?? 0,
    day: parts.day ?? 0,
    hour: parts.hour ?? 0,
    minute: parts.minute ?? 0,
    second: parts.second ?? 0,
  };
};

/** Offset of `timeZone` from UTC at the given instant, in milliseconds (London summer = +3_600_000). */
export const offsetAt = (instantMs: number, timeZone: string): number => {
  const p = localPartsAt(instantMs, timeZone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const wholeSeconds = Math.floor(instantMs / 1000) * 1000;
  return asIfUtc - wholeSeconds;
};

const parseLocalDate = (localDate: string): [number, number, number] => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) throw new Error(`Invalid local date: ${localDate}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

/**
 * Converts a wall-clock time in a timezone to a UTC instant.
 * Example: 2026-07-01 at 540 minutes (9:00) in Europe/London -> 08:00 UTC.
 *
 * In the one-hour "spring forward" gap the time does not exist; we move it forward by the
 * gap, which is what people expect ("2:30 AM" becomes 3:30 AM).
 */
export const localToUtc = (localDate: string, minuteOfDay: number, timeZone: string): number => {
  const [year, month, day] = parseLocalDate(localDate);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  const firstGuess = wallClockAsUtc - offsetAt(wallClockAsUtc, timeZone);
  const secondGuess = wallClockAsUtc - offsetAt(firstGuess, timeZone);
  const candidates = [firstGuess, secondGuess];

  const showsWallClock = (instant: number): boolean => {
    const p = localPartsAt(instant, timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) === wallClockAsUtc;
  };
  const exact = candidates.filter(showsWallClock);

  // Normal case, or the "fall back" hour that happens twice: take the first occurrence.
  if (exact.length > 0) return Math.min(...exact);
  // "Spring forward" gap: the wall-clock time never happens, so move forward past the gap.
  return Math.max(...candidates);
};

/** Day of week (0 = Sunday) of a calendar date. Independent of timezone. */
export const weekdayOf = (localDate: string): number => {
  const [year, month, day] = parseLocalDate(localDate);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

/** The calendar date (YYYY-MM-DD) that a wall clock in `timeZone` shows at the instant. */
export const localDateAt = (instantMs: number, timeZone: string): string => {
  const p = localPartsAt(instantMs, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
};

/** Adds whole days to a calendar date string. */
export const addDays = (localDate: string, days: number): string => {
  const [year, month, day] = parseLocalDate(localDate);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};
