import clsx from 'clsx';
import { useQuery } from '@tanstack/react-query';
import type { Slot } from '@platform/contracts';
import { addDaysTo, formatTime, todayIn, type PublicStaff } from '@platform/sdk';
import { Avatar, EmptyState, Skeleton } from '@platform/ui';
import { CalendarSearch } from 'lucide-react';
import { useTenant } from '../../app/tenant-context';

const DAYS_SHOWN = 21;

export const ANYONE = 'any';

/** "Anyone available" plus each person who performs the service. */
export const StaffPicker = ({
  staff,
  value,
  onChange,
}: {
  staff: PublicStaff[];
  value: string;
  onChange: (id: string) => void;
}) => (
  <div
    className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
    role="radiogroup"
    aria-label="Who would you like to see?"
  >
    {[{ id: ANYONE, displayName: 'Anyone available', title: 'Fastest option' }, ...staff].map(
      (person) => {
        const selected = value === person.id;
        return (
          <button
            key={person.id}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(person.id)}
            className={clsx(
              'flex shrink-0 items-center gap-3 rounded-2xl px-3 py-2 text-left ring-1 transition',
              selected ? 'bg-brand-soft ring-brand' : 'bg-surface ring-line hover:ring-ink-faint',
            )}
          >
            <Avatar name={person.id === ANYONE ? '✦' : person.displayName} size="sm" />
            <span>
              <span className="block text-sm font-semibold text-ink">{person.displayName}</span>
              {person.title ? (
                <span className="block text-xs text-ink-muted">{person.title}</span>
              ) : null}
            </span>
          </button>
        );
      },
    )}
  </div>
);

/** A swipeable strip of the next three weeks. */
export const DateStrip = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) => {
  const { tenant } = useTenant();
  const today = todayIn(tenant.timezone);
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDaysTo(today, i));
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';

  return (
    <div
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
      role="radiogroup"
      aria-label="Choose a day"
    >
      {days.map((day) => {
        const date = new Date(`${day}T12:00:00Z`);
        const selected = value === day;
        return (
          <button
            key={day}
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(day)}
            className={clsx(
              'flex w-16 shrink-0 flex-col items-center rounded-2xl py-3 ring-1 transition',
              selected
                ? 'bg-brand text-white ring-brand shadow-card'
                : 'bg-surface text-ink ring-line hover:ring-ink-faint',
            )}
          >
            <span
              className={clsx('text-xs font-medium', selected ? 'text-white/80' : 'text-ink-muted')}
            >
              {day === today
                ? 'Today'
                : date.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })}
            </span>
            <span className="text-lg font-bold">{date.getUTCDate()}</span>
            <span className={clsx('text-xs', selected ? 'text-white/80' : 'text-ink-faint')}>
              {date.toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' })}
            </span>
          </button>
        );
      })}
    </div>
  );
};

const partOfDay = (iso: string, timeZone: string): 'Morning' | 'Afternoon' | 'Evening' => {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hour12: false }).format(
      new Date(iso),
    ),
  );
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
};

/** Picks one slot per start time when "anyone" is chosen, so the grid stays tidy. */
const uniqueByTime = (slots: Slot[]) => {
  const seen = new Set<string>();
  return slots.filter((slot) =>
    seen.has(slot.startsAt) ? false : (seen.add(slot.startsAt), true),
  );
};

/** Free times for the chosen day, grouped into morning, afternoon and evening. */
export const SlotGrid = ({
  serviceId,
  packageId,
  staffId,
  date,
  busySlot,
  onPick,
}: {
  serviceId: string;
  packageId?: string;
  staffId: string;
  date: string;
  busySlot: string | null;
  onPick: (slot: Slot) => void;
}) => {
  const { api, tenant } = useTenant();
  const profile = useQuery({ queryKey: ['profile'], queryFn: api.profile, staleTime: 60_000 });
  const availability = useQuery({
    queryKey: ['availability', serviceId, packageId ?? '', staffId, date],
    queryFn: () =>
      api.availability(serviceId, date, staffId === ANYONE ? undefined : staffId, packageId),
  });

  if (availability.isPending) {
    return (
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    );
  }
  if (availability.isError) {
    return (
      <EmptyState title="Times did not load" body="Please check your connection and try again." />
    );
  }

  const slots =
    staffId === ANYONE ? uniqueByTime(availability.data.slots) : availability.data.slots;
  if (slots.length === 0) {
    const open = profile.data?.hours ?? null;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const [title, body] =
      open && open.length === 0
        ? [
            'Online booking opens soon',
            'This business has not set its opening hours yet. Please contact them to book.',
          ]
        : open && !open.some((h) => h.weekday === weekday)
          ? ['Closed on this day', 'Please pick another day.']
          : [
              'Fully booked on this day',
              staffId === ANYONE
                ? 'Try another day. New times open up when bookings change.'
                : 'Try another day, or choose “Anyone available” to see more times.',
            ];
    return <EmptyState icon={<CalendarSearch />} title={title} body={body} />;
  }

  const groups = (['Morning', 'Afternoon', 'Evening'] as const)
    .map((label) => ({
      label,
      items: slots.filter((s) => partOfDay(s.startsAt, tenant.timezone) === label),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <div key={group.label} className="animate-rise">
          <h3 className="mb-2 text-sm font-semibold text-ink-muted">{group.label}</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {group.items.map((slot) => (
              <button
                key={`${slot.staffId}-${slot.startsAt}`}
                disabled={busySlot !== null}
                onClick={() => onPick(slot)}
                className={clsx(
                  'h-12 rounded-xl bg-surface font-semibold text-ink ring-1 ring-line transition',
                  'hover:bg-brand hover:text-white hover:ring-brand disabled:opacity-60',
                  busySlot === slot.startsAt && 'animate-shimmer bg-brand text-white',
                )}
              >
                {formatTime(slot.startsAt, tenant.timezone, tenant.country)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
