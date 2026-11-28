/** A half-open time range [start, end) in epoch milliseconds. */
export interface Interval {
  start: number;
  end: number;
}

export const MINUTE_MS = 60_000;

/** True when two half-open ranges share at least one millisecond. Touching ends do not overlap. */
export const overlaps = (a: Interval, b: Interval): boolean => a.start < b.end && b.start < a.end;

export const overlapsAny = (candidate: Interval, busy: readonly Interval[]): boolean =>
  busy.some((b) => overlaps(candidate, b));

/** True when `inner` lies completely inside `outer`. */
export const contains = (outer: Interval, inner: Interval): boolean =>
  inner.start >= outer.start && inner.end <= outer.end;

/**
 * The time a booking blocks on a calendar: the service itself plus the preparation
 * time before it and the clean-up time after it.
 */
export const blockedInterval = (
  startsAt: number,
  durationMin: number,
  bufferBeforeMin: number,
  bufferAfterMin: number,
): Interval => ({
  start: startsAt - bufferBeforeMin * MINUTE_MS,
  end: startsAt + (durationMin + bufferAfterMin) * MINUTE_MS,
});
