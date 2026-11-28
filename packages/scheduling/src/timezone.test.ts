import { describe, expect, it } from 'vitest';
import { addDays, localDateAt, localToUtc, offsetAt, weekdayOf } from './timezone';

const iso = (ms: number) => new Date(ms).toISOString();

describe('localToUtc', () => {
  it('converts London winter time (GMT, no offset)', () => {
    expect(iso(localToUtc('2026-01-15', 9 * 60, 'Europe/London'))).toBe('2026-01-15T09:00:00.000Z');
  });

  it('converts London summer time (BST, +1)', () => {
    expect(iso(localToUtc('2026-07-01', 9 * 60, 'Europe/London'))).toBe('2026-07-01T08:00:00.000Z');
  });

  it('converts Karachi time (always +5, no DST)', () => {
    expect(iso(localToUtc('2026-07-01', 9 * 60, 'Asia/Karachi'))).toBe('2026-07-01T04:00:00.000Z');
    expect(iso(localToUtc('2026-01-01', 9 * 60, 'Asia/Karachi'))).toBe('2026-01-01T04:00:00.000Z');
  });

  it('converts New York across DST (EST -5, EDT -4)', () => {
    expect(iso(localToUtc('2026-01-15', 9 * 60, 'America/New_York'))).toBe(
      '2026-01-15T14:00:00.000Z',
    );
    expect(iso(localToUtc('2026-07-15', 9 * 60, 'America/New_York'))).toBe(
      '2026-07-15T13:00:00.000Z',
    );
  });

  it('handles the US spring-forward day (2026-03-08) correctly after the change', () => {
    // 9:00 AM on the change day is already EDT.
    expect(iso(localToUtc('2026-03-08', 9 * 60, 'America/New_York'))).toBe(
      '2026-03-08T13:00:00.000Z',
    );
  });

  it('moves a time inside the spring-forward gap forward by an hour', () => {
    // 2:30 AM does not exist in New York on 2026-03-08; it becomes 3:30 AM EDT = 07:30 UTC.
    expect(iso(localToUtc('2026-03-08', 2 * 60 + 30, 'America/New_York'))).toBe(
      '2026-03-08T07:30:00.000Z',
    );
  });

  it('handles the UK fall-back day (2026-10-25)', () => {
    expect(iso(localToUtc('2026-10-25', 9 * 60, 'Europe/London'))).toBe('2026-10-25T09:00:00.000Z');
  });

  it('supports end of day (24:00)', () => {
    expect(iso(localToUtc('2026-01-15', 24 * 60, 'Asia/Karachi'))).toBe('2026-01-15T19:00:00.000Z');
  });

  it('rejects a malformed date', () => {
    expect(() => localToUtc('15/01/2026', 0, 'Asia/Karachi')).toThrow('Invalid local date');
  });
});

describe('helpers', () => {
  it('reports offsets', () => {
    expect(offsetAt(Date.UTC(2026, 6, 1), 'Europe/London')).toBe(3_600_000);
    expect(offsetAt(Date.UTC(2026, 6, 1), 'Asia/Karachi')).toBe(5 * 3_600_000);
  });

  it('finds the weekday of a date', () => {
    expect(weekdayOf('2026-11-28')).toBe(6); // Saturday
    expect(weekdayOf('2026-11-29')).toBe(0); // Sunday
  });

  it('finds the local date at an instant', () => {
    // 20:00 UTC on 28 Nov is already 29 Nov in Karachi.
    expect(localDateAt(Date.UTC(2026, 10, 28, 20), 'Asia/Karachi')).toBe('2026-11-29');
    expect(localDateAt(Date.UTC(2026, 10, 28, 20), 'America/Los_Angeles')).toBe('2026-11-28');
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('ambiguous fall-back hour', () => {
  it('uses the first occurrence of 1:30 AM when New York falls back (2026-11-01)', () => {
    // 1:30 AM EDT (-4) = 05:30 UTC comes before 1:30 AM EST (-5) = 06:30 UTC.
    expect(new Date(localToUtc('2026-11-01', 90, 'America/New_York')).toISOString()).toBe(
      '2026-11-01T05:30:00.000Z',
    );
  });
});
