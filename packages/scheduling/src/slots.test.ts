import { describe, expect, it } from 'vitest';
import { MINUTE_MS } from './interval';
import { findFreeSlots, isSlotBookable, type StaffDay } from './slots';

const TZ = 'Asia/Karachi';
const DATE = '2026-12-01'; // Tuesday
const TUESDAY = 2;
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return Date.UTC(2026, 11, 1, (h ?? 0) - 5, m ?? 0); // Karachi is UTC+5
};
const longAgo = Date.UTC(2020, 0, 1);

const ayesha = (busy: StaffDay['busy'] = []): StaffDay => ({
  staffId: 'AYESHA',
  weeklyHours: [{ weekday: TUESDAY, startMin: 9 * 60, endMin: 12 * 60 }],
  busy,
});

const facial = { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 };
const startsOf = (slots: { startsAt: number }[]) =>
  slots.map((s) => new Date(s.startsAt + 5 * 60 * MINUTE_MS).toISOString().slice(11, 16));

describe('findFreeSlots', () => {
  it('offers every 15 minutes while the whole service fits in working hours', () => {
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [ayesha()],
      nowMs: longAgo,
    });
    expect(startsOf(slots)).toEqual([
      '09:00',
      '09:15',
      '09:30',
      '09:45',
      '10:00',
      '10:15',
      '10:30',
      '10:45',
      '11:00',
    ]);
  });

  it('returns nothing on a day the person does not work', () => {
    const slots = findFreeSlots({
      date: '2026-12-02',
      timeZone: TZ,
      service: facial,
      staff: [ayesha()],
      nowMs: longAgo,
    });
    expect(slots).toEqual([]);
  });

  it('hides times that overlap an existing booking', () => {
    const booked = { start: at('10:00'), end: at('11:00') };
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [ayesha([booked])],
      nowMs: longAgo,
    });
    expect(startsOf(slots)).toEqual(['09:00', '11:00']);
  });

  it('allows a booking to start exactly when the previous one ends', () => {
    const booked = { start: at('09:00'), end: at('10:00') };
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [ayesha([booked])],
      nowMs: longAgo,
    });
    expect(startsOf(slots)[0]).toBe('10:00');
  });

  it('respects buffer time after the service', () => {
    const withCleanup = { ...facial, bufferAfterMin: 15 };
    const booked = { start: at('10:30'), end: at('11:30') };
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: withCleanup,
      staff: [ayesha([booked])],
      nowMs: longAgo,
    });
    // 9:15 + 60 + 15 cleanup = 10:30, which just touches the next booking.
    expect(startsOf(slots)).toEqual(['09:00', '09:15']);
  });

  it('hides slots in the past and inside the minimum notice', () => {
    const now = at('09:20');
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [ayesha()],
      nowMs: now,
      minNoticeMin: 60,
    });
    expect(startsOf(slots)[0]).toBe('10:30');
  });

  it('merges several staff members, sorted by time', () => {
    const sara: StaffDay = {
      staffId: 'SARA',
      weeklyHours: [{ weekday: TUESDAY, startMin: 10 * 60, endMin: 11 * 60 }],
      busy: [],
    };
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [ayesha(), sara],
      nowMs: longAgo,
    });
    const at10 = slots.filter((s) => s.startsAt === at('10:00')).map((s) => s.staffId);
    expect(at10).toEqual(['AYESHA', 'SARA']);
  });

  it('supports split shifts (morning and evening)', () => {
    const split: StaffDay = {
      staffId: 'AYESHA',
      weeklyHours: [
        { weekday: TUESDAY, startMin: 9 * 60, endMin: 10 * 60 },
        { weekday: TUESDAY, startMin: 17 * 60, endMin: 18 * 60 },
      ],
      busy: [],
    };
    const slots = findFreeSlots({
      date: DATE,
      timeZone: TZ,
      service: facial,
      staff: [split],
      nowMs: longAgo,
    });
    expect(startsOf(slots)).toEqual(['09:00', '17:00']);
  });
});

describe('isSlotBookable', () => {
  const base = { date: DATE, timeZone: TZ, service: facial, nowMs: longAgo };

  it('accepts a free slot inside hours', () => {
    expect(isSlotBookable({ ...base, staff: ayesha(), startsAt: at('09:30') })).toBe(true);
  });

  it('refuses a slot that runs past closing time', () => {
    expect(isSlotBookable({ ...base, staff: ayesha(), startsAt: at('11:30') })).toBe(false);
  });

  it('refuses a slot that overlaps another booking', () => {
    const busy = [{ start: at('10:00'), end: at('10:30') }];
    expect(isSlotBookable({ ...base, staff: ayesha(busy), startsAt: at('09:45') })).toBe(false);
  });

  it('refuses a slot in the past', () => {
    expect(
      isSlotBookable({ ...base, nowMs: at('10:00'), staff: ayesha(), startsAt: at('09:00') }),
    ).toBe(false);
  });
});
