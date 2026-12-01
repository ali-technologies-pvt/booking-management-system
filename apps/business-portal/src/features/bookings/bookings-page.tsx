import { useMemo, useState, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Ban, CalendarRange, Download, ListChecks, SearchX, UserX, Wallet } from 'lucide-react';
import { can, type Appointment, type AppointmentStatus } from '@platform/contracts';
import {
  addDaysTo,
  applyBookingFilters,
  countByWhen,
  defaultBookingFilters,
  filtersFromParams,
  filtersToParams,
  formatDay,
  formatMoney,
  paidPrice,
  rangeDays,
  todayIn,
  type BookingFilters,
  type BookingRange,
} from '@platform/sdk';
import {
  BookingFilterBar,
  Button,
  Card,
  CountUp,
  EmptyState,
  PageHeader,
  Skeleton,
} from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { AppointmentRow } from '../today/appointment-row';
import { dayRange } from '../today/day-range';

const statuses: { value: AppointmentStatus; label: string }[] = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'pending_payment', label: 'Awaiting payment' },
  { value: 'checked_in', label: 'Checked in' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
];

/** The bookings list opens on the next 30 days; "any time" is not offered (it has no end). */
const defaults: BookingFilters = { ...defaultBookingFilters, range: 'next30', sort: 'soonest' };
const ranges: BookingRange[] = [
  'today',
  'next7',
  'next30',
  'last30',
  'last90',
  'thisYear',
  'custom',
];
/** The API answers up to 62 days at a time; longer ranges are fetched in pieces. */
const CHUNK_DAYS = 60;
const MAX_DAYS = 366;

/** The windows' bookings as one list (each once), kept stable while nothing changes. */
const combineWindows = (
  results: { data?: Appointment[]; isPending: boolean; error: unknown }[],
) => ({
  all: [...new Map(results.flatMap((r) => r.data ?? []).map((a) => [a.id, a])).values()],
  loading: results.some((r) => r.isPending),
  failed: results.some((r) => r.error),
});

/** Every booking in a date range, with search and filters, grouped by day. */
export const BookingsPage = () => {
  const { api, session } = useSignedIn();
  const business = useBusiness();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params, defaults), [params]);
  const setFilters = (next: BookingFilters) =>
    setParams(filtersToParams(next, defaults), { replace: true, preventScrollReset: true });
  const [now] = useState(() => new Date());
  const runsDesk = can(session.user.role, 'manageBookings');

  // Which days to load. Open-ended custom dates get a sensible other end.
  const today = todayIn(business.timezone, now);
  const days = rangeDays(filters, business.timezone, now);
  const fromDay = days.from ?? addDaysTo(days.to ?? today, -29);
  let toDay = days.to ?? addDaysTo(fromDay, 29);
  const capped = Date.parse(toDay) - Date.parse(fromDay) > MAX_DAYS * 86_400_000;
  if (capped) toDay = addDaysTo(fromDay, MAX_DAYS - 1);
  const windows: { from: string; to: string }[] = [];
  for (let start = fromDay; start <= toDay; start = addDaysTo(start, CHUNK_DAYS)) {
    const end = addDaysTo(start, CHUNK_DAYS - 1) < toDay ? addDaysTo(start, CHUNK_DAYS - 1) : toDay;
    windows.push({
      from: dayRange(start, business.timezone).from,
      to: dayRange(end, business.timezone).to,
    });
  }

  const { all, loading, failed } = useQueries({
    queries: windows.map((w) => ({
      queryKey: ['appointments', 'list', w.from, w.to],
      queryFn: () => api.appointments(w.from, w.to),
    })),
    combine: combineWindows,
  });

  const services = useQuery({ queryKey: ['services'], queryFn: () => api.services() });
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.staff() });

  // The date range is applied by what was loaded; everything else filters here.
  const counts = countByWhen(all, now.getTime());
  const shown = applyBookingFilters(all, filters, { timeZone: business.timezone, now });
  const live = shown.filter((a) => a.status !== 'cancelled' && a.status !== 'no_show');
  const value = live.reduce((sum, a) => sum + paidPrice(a), 0);

  const groups: { day: string; items: Appointment[] }[] = [];
  const byPrice = filters.sort === 'priceHigh' || filters.sort === 'priceLow';
  for (const a of shown) {
    const day = byPrice ? 'By price' : formatDay(a.startsAt, business.timezone, business.country);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(a);
    else groups.push({ day, items: [a] });
  }

  return (
    <>
      <PageHeader
        title="Bookings"
        subtitle="Every booking in one list. Search a client, or narrow by date, status, treatment, team member, payment and price."
        actions={
          runsDesk ? (
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              disabled={shown.length === 0}
              onClick={() => downloadCsv(shown, business.timezone, business.country)}
            >
              Export CSV
            </Button>
          ) : null
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          icon={<ListChecks className="size-5" />}
          label="Bookings shown"
          value={<CountUp value={shown.length} />}
          tone="bg-brand text-on-brand"
          iconTone="bg-surface text-brand-ink"
        />
        <Tile
          icon={<Wallet className="size-5" />}
          label="Booked value"
          value={
            <CountUp
              value={value}
              format={(n) => formatMoney(Math.round(n), business.currency).replace(/\.00$/, '')}
            />
          }
          tone="bg-accent-soft text-ink"
          iconTone="bg-brand-accent text-on-accent"
        />
        <Tile
          icon={<Ban className="size-5" />}
          label="Cancelled"
          value={<CountUp value={shown.filter((a) => a.status === 'cancelled').length} />}
        />
        <Tile
          icon={<UserX className="size-5" />}
          label="No-shows"
          value={<CountUp value={shown.filter((a) => a.status === 'no_show').length} />}
        />
      </div>

      <Card className="mb-6 p-4 sm:p-5">
        <BookingFilterBar
          filters={filters}
          onChange={setFilters}
          counts={counts}
          resultCount={shown.length}
          services={(services.data ?? []).map((s) => ({ id: s.id, name: s.name }))}
          staff={(staff.data ?? []).map((s) => ({ id: s.id, name: s.displayName }))}
          statuses={statuses}
          currency={business.currency}
          country={business.country}
          searchPlaceholder="Search client, phone, email, treatment or staff"
          ranges={ranges}
          defaults={defaults}
        />
        {capped ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-warn">
            <CalendarRange className="size-4" /> Showing the first 12 months of that range.
          </p>
        ) : null}
      </Card>

      {failed ? (
        <Card className="p-5 text-sm text-bad">
          Could not load bookings. Try again in a moment.
        </Card>
      ) : loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : shown.length === 0 ? (
        <Card>
          <EmptyState
            icon={<SearchX className="size-5" />}
            title={all.length === 0 ? 'No bookings in these dates' : 'No bookings match'}
            body={
              all.length === 0
                ? 'Pick other dates to see more.'
                : 'Try another search word or remove a filter.'
            }
            action={
              <Button variant="secondary" onClick={() => setFilters(defaults)}>
                Reset filters
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <Card key={group.day} className="p-2 sm:p-3">
              <h2 className="flex items-center justify-between px-3 pt-2 pb-1 text-sm font-semibold text-ink-muted">
                <span className="font-display text-[15px] text-ink">{group.day}</span>
                <span className="num">
                  {group.items.length} {group.items.length === 1 ? 'booking' : 'bookings'}
                </span>
              </h2>
              <ul className="flex flex-col">
                {group.items.map((a) => (
                  <AppointmentRow key={a.id} appointment={a} />
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
};

const Tile = ({
  icon,
  label,
  value,
  tone = 'bg-surface text-ink ring-1 ring-line',
  iconTone = 'bg-brand-soft text-brand-ink',
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  tone?: string;
  iconTone?: string;
}) => (
  <div
    className={`flex min-w-0 items-center gap-4 rounded-[var(--radius-card)] p-4 sm:p-5 ${tone}`}
  >
    <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${iconTone}`}>
      {icon}
    </span>
    <div className="min-w-0">
      <p className="text-sm font-medium opacity-80">{label}</p>
      <p className="num text-2xl leading-tight font-bold">{value}</p>
    </div>
  </div>
);

/** The filtered list as a spreadsheet file, in the business's own time zone. */
const downloadCsv = (rows: Appointment[], timeZone: string, country: string) => {
  const locale = country === 'US' ? 'en-US' : 'en-GB';
  const stamp = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  const cell = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const lines = [
    [
      'Date and time',
      'Client',
      'Phone',
      'Email',
      'Treatment',
      'Package',
      'With',
      'Branch',
      'Status',
      'Price',
      'Discount',
      'Payment',
      'Promo code',
    ],
    ...rows.map((a) => [
      stamp(a.startsAt),
      a.client.name,
      a.client.phone,
      a.client.email,
      a.service.name,
      a.service.packageName ?? '',
      a.staff.displayName,
      a.branch?.name ?? '',
      a.status,
      (a.priceMinor / 100).toFixed(2),
      (a.discountMinor / 100).toFixed(2),
      a.paymentMethod,
      a.promoCode ?? '',
    ]),
  ];
  const blob = new Blob([lines.map((l) => l.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `bookings-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
};
