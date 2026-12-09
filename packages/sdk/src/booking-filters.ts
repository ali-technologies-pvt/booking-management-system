import type { AppointmentStatus, PaymentMethod } from '@platform/contracts';
import { addDaysTo, todayIn } from './time';

/**
 * Filters for any list of bookings: the client's own visits in the Client Portal and the
 * business's bookings list. Pure functions, so both portals filter the same way, the state
 * fits in the address bar (shareable, survives Back) and it is easy to test.
 */

/** What every filterable booking has. The business list adds the client. */
export interface FilterableBooking {
  id: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  priceMinor: number;
  discountMinor?: number;
  paymentMethod: PaymentMethod;
  service: { id: string; name: string; packageName: string | null };
  staff: { id: string; displayName: string };
  client?: { name: string; phone: string; email: string };
}

export const bookingWhenValues = ['all', 'upcoming', 'past', 'cancelled'] as const;
export type BookingWhen = (typeof bookingWhenValues)[number];

export const bookingRangeValues = [
  'any',
  'today',
  'next7',
  'next30',
  'last30',
  'last90',
  'thisYear',
  'custom',
] as const;
export type BookingRange = (typeof bookingRangeValues)[number];

export const bookingSortValues = ['smart', 'soonest', 'latest', 'priceHigh', 'priceLow'] as const;
export type BookingSort = (typeof bookingSortValues)[number];

export const bookingRangeLabels: Record<BookingRange, string> = {
  any: 'Any time',
  today: 'Today',
  next7: 'Next 7 days',
  next30: 'Next 30 days',
  last30: 'Last 30 days',
  last90: 'Last 3 months',
  thisYear: 'This year',
  custom: 'Pick dates',
};

export const bookingSortLabels: Record<BookingSort, string> = {
  smart: 'Upcoming first, then recent',
  soonest: 'Date, soonest first',
  latest: 'Date, latest first',
  priceHigh: 'Price, high to low',
  priceLow: 'Price, low to high',
};

export interface BookingFilters {
  /** Free text: treatment, package, staff, and for the business the client's name, phone, email. */
  q: string;
  when: BookingWhen;
  /** Empty means every status. */
  statuses: AppointmentStatus[];
  range: BookingRange;
  /** YYYY-MM-DD in the business's time zone, used when range is 'custom'. */
  from: string | null;
  to: string | null;
  serviceId: string | null;
  staffId: string | null;
  payment: PaymentMethod | null;
  /** Price after any promo discount, in major units (e.g. 50 for £50). */
  minPrice: number | null;
  maxPrice: number | null;
  sort: BookingSort;
}

export const defaultBookingFilters: BookingFilters = {
  q: '',
  when: 'all',
  statuses: [],
  range: 'any',
  from: null,
  to: null,
  serviceId: null,
  staffId: null,
  payment: null,
  minPrice: null,
  maxPrice: null,
  sort: 'smart',
};

const statusValues: readonly AppointmentStatus[] = [
  'pending_payment',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'no_show',
];
const paymentValues: readonly PaymentMethod[] = ['pay_at_clinic', 'card', 'bank_transfer'];
const isDate = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);
const oneOf = <T extends string>(values: readonly T[], value: string | null): T | null =>
  value !== null && (values as readonly string[]).includes(value) ? (value as T) : null;
const price = (value: string | null): number | null => {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Read filters from the address bar; anything unknown falls back to the default. */
export const filtersFromParams = (
  params: URLSearchParams,
  defaults: BookingFilters = defaultBookingFilters,
): BookingFilters => ({
  q: params.get('q') ?? defaults.q,
  when: oneOf(bookingWhenValues, params.get('when')) ?? defaults.when,
  statuses: params.has('status')
    ? (params.get('status') ?? '')
        .split(',')
        .filter((s): s is AppointmentStatus => oneOf(statusValues, s) !== null)
    : defaults.statuses,
  range: oneOf(bookingRangeValues, params.get('range')) ?? defaults.range,
  from: isDate(params.get('from')) ? params.get('from') : defaults.from,
  to: isDate(params.get('to')) ? params.get('to') : defaults.to,
  serviceId: params.get('service') || defaults.serviceId,
  staffId: params.get('staff') || defaults.staffId,
  payment: oneOf(paymentValues, params.get('pay')) ?? defaults.payment,
  minPrice: price(params.get('min')) ?? defaults.minPrice,
  maxPrice: price(params.get('max')) ?? defaults.maxPrice,
  sort: oneOf(bookingSortValues, params.get('sort')) ?? defaults.sort,
});

/** Only what differs from the defaults goes in the address, so links stay short. */
export const filtersToParams = (
  filters: BookingFilters,
  defaults: BookingFilters = defaultBookingFilters,
): URLSearchParams => {
  const params = new URLSearchParams();
  const put = (key: string, value: string | number | null, fallback: string | number | null) => {
    if (value !== null && value !== '' && value !== fallback) params.set(key, String(value));
  };
  put('q', filters.q.trim(), defaults.q);
  put('when', filters.when, defaults.when);
  const statuses = filters.statuses.join(',');
  if (statuses !== defaults.statuses.join(',')) params.set('status', statuses);
  put('range', filters.range, defaults.range);
  if (filters.range === 'custom') {
    put('from', filters.from, null);
    put('to', filters.to, null);
  }
  put('service', filters.serviceId, defaults.serviceId);
  put('staff', filters.staffId, defaults.staffId);
  put('pay', filters.payment, defaults.payment);
  put('min', filters.minPrice, defaults.minPrice);
  put('max', filters.maxPrice, defaults.maxPrice);
  put('sort', filters.sort, defaults.sort);
  return params;
};

/**
 * The calendar days a range covers, in the business's time zone, both ends included.
 * Null on a side means open-ended.
 */
export const rangeDays = (
  filters: Pick<BookingFilters, 'range' | 'from' | 'to'>,
  timeZone: string,
  now = new Date(),
): { from: string | null; to: string | null } => {
  const today = todayIn(timeZone, now);
  switch (filters.range) {
    case 'any':
      return { from: null, to: null };
    case 'today':
      return { from: today, to: today };
    case 'next7':
      return { from: today, to: addDaysTo(today, 6) };
    case 'next30':
      return { from: today, to: addDaysTo(today, 29) };
    case 'last30':
      return { from: addDaysTo(today, -29), to: today };
    case 'last90':
      return { from: addDaysTo(today, -89), to: today };
    case 'thisYear':
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case 'custom': {
      const [a, b] = [filters.from, filters.to];
      // Dates typed the wrong way round still mean the days between them.
      return a && b && a > b ? { from: b, to: a } : { from: a, to: b };
    }
  }
};

/** A visit still to come: not over yet, and not cancelled, missed or done. */
export const isUpcoming = (booking: FilterableBooking, nowMs: number): boolean =>
  Date.parse(booking.endsAt) > nowMs &&
  booking.status !== 'cancelled' &&
  booking.status !== 'no_show' &&
  booking.status !== 'completed';

/** What the client actually pays, after any promo code. */
export const paidPrice = (booking: FilterableBooking): number =>
  booking.priceMinor - (booking.discountMinor ?? 0);

const fold = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

const haystack = (b: FilterableBooking) =>
  fold(
    [
      b.service.name,
      b.service.packageName ?? '',
      b.staff.displayName,
      b.client?.name ?? '',
      b.client?.email ?? '',
      // Phone numbers match with or without spaces and the leading +.
      (b.client?.phone ?? '').replace(/\D/g, ''),
    ].join(' '),
  );

/** Every word typed has to match somewhere, in any order. */
const matchesText = (b: FilterableBooking, q: string): boolean => {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = haystack(b);
  return words.every((w) => text.includes(/^\+?\d[\d\s-]*$/.test(w) ? w.replace(/\D/g, '') : w));
};

export const applyBookingFilters = <T extends FilterableBooking>(
  bookings: readonly T[],
  filters: BookingFilters,
  { timeZone, now = new Date() }: { timeZone: string; now?: Date },
): T[] => {
  const nowMs = now.getTime();
  const days = rangeDays(filters, timeZone, now);
  const statuses = new Set(filters.statuses);
  const dayOf = (iso: string) => todayIn(timeZone, new Date(iso));
  const result = bookings.filter((b) => {
    if (filters.when === 'upcoming' && !isUpcoming(b, nowMs)) return false;
    if (filters.when === 'past' && (isUpcoming(b, nowMs) || b.status === 'cancelled')) return false;
    if (filters.when === 'cancelled' && b.status !== 'cancelled') return false;
    if (statuses.size > 0 && !statuses.has(b.status)) return false;
    if (days.from || days.to) {
      const day = dayOf(b.startsAt);
      if (days.from && day < days.from) return false;
      if (days.to && day > days.to) return false;
    }
    if (filters.serviceId && b.service.id !== filters.serviceId) return false;
    if (filters.staffId && b.staff.id !== filters.staffId) return false;
    if (filters.payment && b.paymentMethod !== filters.payment) return false;
    const amount = paidPrice(b) / 100;
    if (filters.minPrice !== null && amount < filters.minPrice) return false;
    if (filters.maxPrice !== null && amount > filters.maxPrice) return false;
    return matchesText(b, filters.q);
  });
  const smart = (a: T, b: T) => {
    const ua = isUpcoming(a, nowMs);
    const ub = isUpcoming(b, nowMs);
    if (ua !== ub) return ua ? -1 : 1;
    return ua
      ? Date.parse(a.startsAt) - Date.parse(b.startsAt)
      : Date.parse(b.startsAt) - Date.parse(a.startsAt);
  };
  const by: Record<BookingSort, (a: T, b: T) => number> = {
    smart,
    soonest: (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt),
    latest: (a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt),
    priceHigh: (a, b) =>
      paidPrice(b) - paidPrice(a) || Date.parse(a.startsAt) - Date.parse(b.startsAt),
    priceLow: (a, b) =>
      paidPrice(a) - paidPrice(b) || Date.parse(a.startsAt) - Date.parse(b.startsAt),
  };
  return result.sort(by[filters.sort]);
};

/** How many filters are switched on, beyond the tab and the sort order (for the Filters button). */
export const activeFilterCount = (filters: BookingFilters): number =>
  [
    filters.statuses.length > 0,
    filters.range !== 'any',
    filters.serviceId !== null,
    filters.staffId !== null,
    filters.payment !== null,
    filters.minPrice !== null || filters.maxPrice !== null,
  ].filter(Boolean).length;

/** Counts for the Upcoming / Past / Cancelled tabs. */
export const countByWhen = (
  bookings: readonly FilterableBooking[],
  nowMs: number,
): Record<BookingWhen, number> => {
  const counts: Record<BookingWhen, number> = { all: 0, upcoming: 0, past: 0, cancelled: 0 };
  for (const b of bookings) {
    counts.all += 1;
    if (b.status === 'cancelled') counts.cancelled += 1;
    else if (isUpcoming(b, nowMs)) counts.upcoming += 1;
    else counts.past += 1;
  }
  return counts;
};
