import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  applyBookingFilters,
  countByWhen,
  defaultBookingFilters,
  filtersFromParams,
  filtersToParams,
  rangeDays,
  type BookingFilters,
  type FilterableBooking,
} from './booking-filters';

const now = new Date('2026-12-01T12:00:00Z');
const tz = 'Europe/London';

const booking = (over: Partial<FilterableBooking> & { id: string; startsAt: string }) =>
  ({
    status: 'confirmed',
    endsAt: new Date(Date.parse(over.startsAt) + 3_600_000).toISOString(),
    priceMinor: 5000,
    discountMinor: 0,
    paymentMethod: 'pay_at_clinic',
    service: { id: 'svc_facial', name: 'Hydra Facial', packageName: null },
    staff: { id: 'stf_sara', displayName: 'Dr. Sara Khan' },
    client: { name: 'Amna Rauf', phone: '+447700900123', email: 'amna@example.com' },
    ...over,
  }) as FilterableBooking;

const list = [
  booking({ id: 'a', startsAt: '2026-12-03T10:00:00Z' }),
  booking({
    id: 'b',
    startsAt: '2026-12-20T10:00:00Z',
    priceMinor: 12000,
    paymentMethod: 'card',
    service: { id: 'svc_botox', name: 'Botox', packageName: '2 areas' },
    staff: { id: 'stf_ali', displayName: 'Ali Raza' },
  }),
  booking({ id: 'c', startsAt: '2026-11-10T10:00:00Z', status: 'completed' }),
  booking({ id: 'd', startsAt: '2026-11-20T10:00:00Z', status: 'cancelled' }),
  booking({ id: 'e', startsAt: '2025-06-01T10:00:00Z', status: 'no_show' }),
];

const run = (over: Partial<BookingFilters>) =>
  applyBookingFilters(list, { ...defaultBookingFilters, ...over }, { timeZone: tz, now }).map(
    (b) => b.id,
  );

describe('booking filters', () => {
  it('splits upcoming, past and cancelled', () => {
    expect(run({ when: 'upcoming' })).toEqual(['a', 'b']);
    expect(run({ when: 'past', sort: 'latest' })).toEqual(['c', 'e']);
    expect(run({ when: 'cancelled' })).toEqual(['d']);
    expect(countByWhen(list, now.getTime())).toEqual({
      all: 5,
      upcoming: 2,
      past: 2,
      cancelled: 1,
    });
  });

  it('filters by date range presets and custom dates, either way round', () => {
    expect(run({ range: 'next7' })).toEqual(['a']);
    expect(run({ range: 'last30', sort: 'soonest' })).toEqual(['c', 'd']);
    expect(run({ range: 'custom', from: '2026-12-31', to: '2026-12-10' })).toEqual(['b']);
    expect(rangeDays({ range: 'thisYear', from: null, to: null }, tz, now)).toEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });

  it('filters by status, treatment, staff, payment and price after discount', () => {
    expect(run({ statuses: ['completed', 'no_show'], sort: 'soonest' })).toEqual(['e', 'c']);
    expect(run({ serviceId: 'svc_botox' })).toEqual(['b']);
    expect(run({ staffId: 'stf_ali' })).toEqual(['b']);
    expect(run({ payment: 'card' })).toEqual(['b']);
    expect(run({ minPrice: 100 })).toEqual(['b']);
    expect(run({ maxPrice: 50, when: 'upcoming' })).toEqual(['a']);
  });

  it('searches every word across treatment, staff and client, phones without spaces', () => {
    expect(run({ q: 'botox ali' })).toEqual(['b']);
    expect(run({ q: '7700 900' }).length).toBe(5);
    expect(run({ q: 'nothing like this' })).toEqual([]);
  });

  it('puts upcoming first by default, then the most recent past', () => {
    expect(run({})).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  it('sorts by price', () => {
    expect(run({ when: 'upcoming', sort: 'priceHigh' })).toEqual(['b', 'a']);
  });

  it('round-trips through the address bar and ignores junk', () => {
    const filters: BookingFilters = {
      ...defaultBookingFilters,
      q: 'facial',
      when: 'past',
      statuses: ['completed'],
      range: 'custom',
      from: '2026-01-01',
      to: '2026-02-01',
      staffId: 'stf_sara',
      minPrice: 20,
      sort: 'latest',
    };
    const params = filtersToParams(filters);
    expect(filtersFromParams(params)).toEqual(filters);
    expect(activeFilterCount(filters)).toBe(4);
    expect(filtersFromParams(new URLSearchParams('when=nope&status=bad&min=-3'))).toEqual(
      defaultBookingFilters,
    );
    expect(filtersToParams(defaultBookingFilters).toString()).toBe('');
  });
});
