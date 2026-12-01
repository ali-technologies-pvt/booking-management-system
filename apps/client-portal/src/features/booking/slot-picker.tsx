import clsx from 'clsx';
import { mediaUrl } from '../../lib/config';
import { useQuery } from '@tanstack/react-query';
import type { AvailabilityDays, Slot } from '@platform/contracts';
import { addDaysTo, formatTime, todayIn, type PublicStaff } from '@platform/sdk';
import { useEffect, useRef } from 'react';
import { Avatar, Button, EmptyState, Skeleton } from '@platform/ui';
import { CalendarSearch, ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { useTenant } from '../../app/tenant-context';

const DAYS_SHOWN = 28;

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
  <div className={scrollerClass} role="radiogroup" aria-label="Who would you like to see?">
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
            {person.id === ANYONE ? (
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-ink">
                <Users className="size-4" />
              </span>
            ) : (
              <Avatar
                name={person.displayName}
                src={'photo' in person && person.photo ? mediaUrl(person.photo) : null}
                size="sm"
              />
            )}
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

const scrollerClass =
  '-mx-4 flex gap-2 overflow-x-auto scroll-smooth px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/**
 * A swipeable strip of the coming weeks. Each day shows whether it still has free times, so
 * nobody has to tap through closed or full days to find one.
 */
export const DateStrip = ({
  value,
  onChange,
  freeByDay,
}: {
  value: string;
  onChange: (date: string) => void;
  /** Free start times per day; undefined while it loads. */
  freeByDay?: Map<string, number>;
}) => {
  const { tenant } = useTenant();
  const today = todayIn(tenant.timezone);
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDaysTo(today, i));
  if (!days.includes(value) && value > today) days.push(value);
  const locale = tenant.country === 'US' ? 'en-US' : 'en-GB';
  const scroller = useRef<HTMLDivElement>(null);

  // Keep the chosen day in view, for example after "Go to next free day".
  useEffect(() => {
    const chosen = scroller.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    chosen?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [value]);

  const nudge = (direction: 1 | -1) =>
    scroller.current?.scrollBy({ left: direction * 320, behavior: 'smooth' });

  return (
    <div className="relative">
      <div ref={scroller} className={scrollerClass} role="radiogroup" aria-label="Choose a day">
        {days.map((day) => {
          const date = new Date(`${day}T12:00:00Z`);
          const selected = value === day;
          const free = freeByDay?.get(day);
          const none = free === 0;
          return (
            <button
              key={day}
              role="radio"
              aria-checked={selected}
              aria-label={`${date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}${none ? ', no free times' : free ? `, ${free} free times` : ''}`}
              onClick={() => onChange(day)}
              className={clsx(
                'flex w-[4.25rem] shrink-0 flex-col items-center rounded-2xl pt-2.5 pb-2 ring-1 transition',
                selected
                  ? 'bg-brand text-on-brand ring-brand shadow-card'
                  : none
                    ? 'bg-surface-muted text-ink-faint ring-transparent'
                    : 'bg-surface text-ink ring-line hover:ring-ink-faint',
              )}
            >
              <span
                className={clsx(
                  'text-xs font-medium',
                  selected ? 'text-white/80' : none ? 'text-ink-faint' : 'text-ink-muted',
                )}
              >
                {day === today
                  ? 'Today'
                  : date.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })}
              </span>
              <span className="text-lg font-bold">{date.getUTCDate()}</span>
              <span className={clsx('text-xs', selected ? 'text-white/80' : 'text-ink-faint')}>
                {date.toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' })}
              </span>
              <span
                aria-hidden
                className={clsx(
                  'mt-1.5 h-1.5 rounded-full transition-all',
                  free === undefined
                    ? 'w-1.5 bg-transparent'
                    : none
                      ? 'w-1.5 bg-line'
                      : free < 6
                        ? clsx('w-3', selected ? 'bg-sky' : 'bg-slate')
                        : clsx('w-5', selected ? 'bg-white' : 'bg-brand'),
                )}
              />
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Earlier days"
        onClick={() => nudge(-1)}
        className="absolute top-1/2 -left-5 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line transition hover:bg-surface-muted lg:grid"
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        aria-label="Later days"
        onClick={() => nudge(1)}
        className="absolute top-1/2 -right-5 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-surface text-ink shadow-card ring-1 ring-line transition hover:bg-surface-muted lg:grid"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
};

/** "Today at 10:00", "Tomorrow at 9:30" or "Tue 2 Dec at 10:00", in the business's own time. */
export const nextFreeLabel = (startsAt: string, timeZone: string, country: 'US' | 'GB' | 'PK') => {
  const today = todayIn(timeZone);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(startsAt));
  const when =
    day === today
      ? 'Today'
      : day === addDaysTo(today, 1)
        ? 'Tomorrow'
        : new Intl.DateTimeFormat(country === 'US' ? 'en-US' : 'en-GB', {
            timeZone,
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          }).format(new Date(startsAt));
  return `${when} at ${formatTime(startsAt, timeZone, country)}`;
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
  nextFree,
  onJump,
  taken = [],
  rightAfter = null,
}: {
  /** Times the client already holds for other treatments; overlapping slots are left out. */
  taken?: { startsAt: string; endsAt: string }[];
  /** The start time straight after the client's previous treatment, marked "Right after". */
  rightAfter?: string | null;
  /** The first free time from today, used when this day has none. */
  nextFree?: AvailabilityDays['nextFree'];
  onJump?: (date: string) => void;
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

  const free = availability.data.slots.filter(
    (slot) => !taken.some((t) => slot.startsAt < t.endsAt && t.startsAt < slot.endsAt),
  );
  const slots = staffId === ANYONE ? uniqueByTime(free) : free;
  if (slots.length === 0) {
    const open = profile.data?.hours ?? null;
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const later = nextFree && nextFree.date !== date ? nextFree : null;
    const title =
      open && open.length === 0 && !nextFree
        ? 'Online booking opens soon'
        : open && open.length > 0 && !open.some((h) => h.weekday === weekday)
          ? 'Closed on this day'
          : 'No free times on this day';
    const body =
      open && open.length === 0 && !nextFree
        ? 'This business has not set its opening hours yet. Please contact them to book.'
        : later
          ? `The next free time is ${nextFreeLabel(later.startsAt, tenant.timezone, tenant.country)}.`
          : nextFree === null
            ? 'Everything is booked for now. New times open up when bookings change.'
            : staffId === ANYONE
              ? 'Please pick another day.'
              : 'Try another day, or choose “Anyone available” to see more times.';
    return (
      <EmptyState
        icon={<CalendarSearch />}
        title={title}
        body={body}
        action={
          later && onJump ? (
            <Button onClick={() => onJump(later.date)}>Go to next free day</Button>
          ) : undefined
        }
      />
    );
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
                  'relative h-12 rounded-xl bg-surface font-semibold text-ink ring-1 ring-line transition',
                  'hover:bg-brand hover:text-on-brand hover:ring-brand disabled:opacity-60',
                  busySlot === slot.startsAt && 'animate-shimmer bg-brand text-on-brand',
                  rightAfter === slot.startsAt && 'ring-2 ring-brand',
                )}
              >
                {formatTime(slot.startsAt, tenant.timezone, tenant.country)}
                {rightAfter === slot.startsAt ? (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-brand px-2 py-px text-[10px] font-bold whitespace-nowrap text-on-brand">
                    Right after
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};
