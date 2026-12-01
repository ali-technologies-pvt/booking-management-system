import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { can, type Appointment, type Staff } from '@platform/contracts';
import { localPartsAt, weekdayOf } from '@platform/scheduling';
import { addDaysTo, formatDay, formatTime, minutesToClock, todayIn } from '@platform/sdk';
import { Avatar, Button, Card, Dialog, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { AppointmentRow, statusLabel } from '../today/appointment-row';
import { dayRange } from '../today/day-range';
import { useNow } from '../../lib/use-now';
import { NewBookingForm, type BookingPrefill } from './new-booking-form';

const PX_PER_MIN = 1.6;
const SNAP_MIN = 15;

const minuteOfDay = (iso: string, timeZone: string) => {
  const p = localPartsAt(Date.parse(iso), timeZone);
  return p.hour * 60 + p.minute;
};

/** The hours shown: everyone's working hours that day, widened to fit every booking. */
const visibleWindow = (
  staff: Staff[],
  weekday: number,
  appointments: Appointment[],
  timeZone: string,
) => {
  let start = Infinity;
  let end = -Infinity;
  for (const member of staff) {
    for (const h of member.workingHours) {
      if (h.weekday !== weekday) continue;
      start = Math.min(start, h.startMin);
      end = Math.max(end, h.endMin);
    }
  }
  for (const a of appointments) {
    start = Math.min(start, minuteOfDay(a.startsAt, timeZone));
    end = Math.max(end, minuteOfDay(a.endsAt, timeZone) || 24 * 60);
  }
  if (!Number.isFinite(start)) return { start: 9 * 60, end: 18 * 60 };
  return { start: Math.floor(start / 60) * 60, end: Math.min(24 * 60, Math.ceil(end / 60) * 60) };
};

const blockTone: Record<string, string> = {
  pending_payment: 'bg-warn-soft text-warn border-2 border-dashed border-warn/60',
  confirmed: 'bg-brand text-on-brand',
  checked_in: 'bg-brand-accent text-on-accent',
  completed: 'bg-surface-muted text-ink-muted border border-line',
  cancelled: 'bg-surface-muted text-ink-faint line-through opacity-60',
  no_show: 'bg-bad-soft text-bad opacity-80',
};

const weekdayShort = (date: string, country: 'US' | 'GB' | 'PK') =>
  new Intl.DateTimeFormat(country === 'US' ? 'en-US' : 'en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
  }).format(new Date(`${date}T00:00:00Z`));

/** One column per team member, so reception sees the whole day at a glance. */
export const CalendarPage = () => {
  const { api, session } = useSignedIn();
  // Practitioners see only their own column and cannot add bookings; reception sees everyone.
  const runsDesk = can(session.user.role, 'manageBookings');
  const ownStaffId = session.user.staffId ?? null;
  const business = useBusiness();
  const now = useNow();
  const today = todayIn(business.timezone, new Date(now));
  const [date, setDate] = useState(today);
  const [newBooking, setNewBooking] = useState<BookingPrefill | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const range = dayRange(date, business.timezone);
  const staff = useQuery({ queryKey: ['staff'], queryFn: () => api.staff() });
  const appointments = useQuery({
    queryKey: ['appointments', range.from],
    queryFn: () => api.appointments(range.from, range.to),
  });

  const columns = (staff.data ?? []).filter((s) =>
    runsDesk
      ? s.active || (appointments.data ?? []).some((a) => a.staff.id === s.id)
      : ownStaffId
        ? s.id === ownStaffId
        : (appointments.data ?? []).some((a) => a.staff.id === s.id),
  );
  const list = appointments.data ?? [];
  const view = visibleWindow(columns, weekdayOf(date), list, business.timezone);
  const hours = Array.from({ length: (view.end - view.start) / 60 }, (_, i) => view.start + i * 60);
  const height = (view.end - view.start) * PX_PER_MIN;
  const opened = list.find((a) => a.id === openId) ?? null;

  const dayLabel = formatDay(range.from, business.timezone, business.country);
  const nowMin =
    date === today ? minuteOfDay(new Date(now).toISOString(), business.timezone) : null;
  const weekStart = addDaysTo(date, -((weekdayOf(date) + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => addDaysTo(weekStart, i));

  // Open the day where the action is: the current time today, else the first visit.
  const scroller = useRef<HTMLDivElement>(null);
  const ready = !staff.isPending && !appointments.isPending;
  const firstVisit = list[0] ? minuteOfDay(list[0].startsAt, business.timezone) : null;
  const focusMin = nowMin ?? firstVisit ?? 9 * 60;
  useEffect(() => {
    if (!ready || !scroller.current) return;
    scroller.current.scrollTo({
      top: Math.max(0, (focusMin - view.start - 60) * PX_PER_MIN),
      behavior: 'smooth',
    });
    // Only when the day or data first arrives, not on every minute tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, date]);

  return (
    <>
      <PageHeader
        title={runsDesk ? 'Calendar' : 'My calendar'}
        subtitle={date === today ? `Today, ${dayLabel}` : dayLabel}
        actions={
          !runsDesk ? null : (
            <Button
              icon={<Plus className="size-4" />}
              onClick={() => setNewBooking({ date, time: '10:00' })}
            >
              New booking
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="secondary"
            aria-label="Previous week"
            icon={<ChevronLeft className="size-4" />}
            onClick={() => setDate(addDaysTo(date, -7))}
          />
          <Button
            size="sm"
            variant="secondary"
            aria-label="Next week"
            icon={<ChevronRight className="size-4" />}
            onClick={() => setDate(addDaysTo(date, 7))}
          />
        </div>
        <div className="flex flex-1 gap-1 overflow-x-auto rounded-xl bg-surface-muted p-1">
          {week.map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setDate(day)}
              aria-pressed={day === date}
              className={`flex min-w-14 flex-1 flex-col items-center rounded-lg px-2 py-1.5 transition-colors ${
                day === date
                  ? 'bg-brand text-on-brand'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`}
            >
              <span className="text-[11px] font-medium opacity-75">
                {weekdayShort(day, business.country)}
              </span>
              <span className="num text-lg leading-tight font-bold">{Number(day.slice(8))}</span>
              <span
                className={`mt-0.5 size-1 rounded-full ${day === today ? (day === date ? 'bg-brand-accent' : 'bg-brand') : 'bg-transparent'}`}
              />
            </button>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setDate(today)}
          disabled={date === today}
        >
          Today
        </Button>
        <input
          type="date"
          aria-label="Pick a date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-8 rounded-lg border border-line bg-surface px-3 text-sm text-ink"
        />
      </div>

      {staff.isPending || appointments.isPending ? (
        <Skeleton className="h-[480px]" />
      ) : columns.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Plus />}
            title="Add your team first"
            body="Each team member gets a column here once you add them on the Team page."
          />
        </Card>
      ) : (
        <Card className="p-0">
          <div ref={scroller} className="max-h-[calc(100dvh-300px)] min-h-[420px] overflow-auto">
            <div
              className="grid min-w-fit"
              style={{ gridTemplateColumns: `56px repeat(${columns.length}, minmax(180px, 1fr))` }}
            >
              <div className="sticky top-0 left-0 z-30 border-b border-line bg-surface" />
              {columns.map((member) => {
                const count = list.filter(
                  (a) => a.staff.id === member.id && a.status !== 'cancelled',
                ).length;
                return (
                  <div
                    key={member.id}
                    className="sticky top-0 z-20 flex items-center gap-2.5 border-b border-l border-line bg-surface px-3 py-3"
                  >
                    <Avatar name={member.displayName} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {member.displayName}
                      </p>
                      <p className="text-xs text-ink-faint">
                        {count} {count === 1 ? 'visit' : 'visits'}
                      </p>
                    </div>
                  </div>
                );
              })}

              <div className="sticky left-0 z-10 bg-surface" style={{ height }}>
                {hours.map((h) => (
                  <div
                    key={h}
                    className={`num absolute right-2 text-[11px] text-ink-faint ${h > view.start ? '-translate-y-2' : 'pt-1'}`}
                    style={{ top: (h - view.start) * PX_PER_MIN }}
                  >
                    {minutesToClock(h)}
                  </div>
                ))}
                {nowMin !== null && nowMin >= view.start && nowMin <= view.end ? (
                  <span
                    className="num absolute right-1 z-10 -translate-y-1/2 rounded bg-brand px-1 text-[10px] font-semibold text-on-brand"
                    style={{ top: (nowMin - view.start) * PX_PER_MIN }}
                  >
                    {minutesToClock(nowMin)}
                  </span>
                ) : null}
              </div>

              {columns.map((member) => {
                const mine = list.filter((a) => a.staff.id === member.id);
                const working = member.workingHours.filter((h) => h.weekday === weekdayOf(date));
                return (
                  <div
                    key={member.id}
                    data-desk={runsDesk}
                    className="relative border-l data-[desk=true]:cursor-copy border-line bg-surface-muted/70"
                    style={{ height }}
                    onClick={(event) => {
                      if (!runsDesk) return;
                      const offset =
                        event.clientY - event.currentTarget.getBoundingClientRect().top;
                      const minute =
                        view.start + Math.floor(offset / PX_PER_MIN / SNAP_MIN) * SNAP_MIN;
                      setNewBooking({ date, time: minutesToClock(minute), staffId: member.id });
                    }}
                  >
                    {working.map((h) => (
                      <div
                        key={h.startMin}
                        className="absolute inset-x-0 bg-surface"
                        style={{
                          top: (h.startMin - view.start) * PX_PER_MIN,
                          height: (h.endMin - h.startMin) * PX_PER_MIN,
                        }}
                      />
                    ))}
                    {hours.map((h) => (
                      <div
                        key={h}
                        className="pointer-events-none absolute inset-x-0 border-t border-line/50"
                        style={{ top: (h - view.start) * PX_PER_MIN }}
                      />
                    ))}
                    {nowMin !== null && nowMin >= view.start && nowMin <= view.end ? (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-[7] h-0.5 bg-brand"
                        style={{ top: (nowMin - view.start) * PX_PER_MIN }}
                      />
                    ) : null}
                    {mine.map((a) => {
                      const top =
                        (minuteOfDay(a.startsAt, business.timezone) - view.start) * PX_PER_MIN;
                      const blockHeight = Math.max(
                        28,
                        ((Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 60_000) * PX_PER_MIN - 2,
                      );
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenId(a.id);
                          }}
                          className={`absolute inset-x-1 z-[6] overflow-hidden rounded-lg px-2.5 py-1.5 text-left transition hover:-translate-y-px hover:shadow-[var(--shadow-lift)] animate-pop ${blockTone[a.status] ?? ''}`}
                          style={{ top, height: blockHeight }}
                          title={`${a.client.name}, ${a.service.name}, ${statusLabel[a.status].label}`}
                        >
                          <p className="truncate text-xs font-semibold">
                            <span className="num mr-1.5 opacity-80">
                              {formatTime(a.startsAt, business.timezone, business.country)}
                            </span>
                            {a.client.name}
                          </p>
                          <p className="truncate text-xs opacity-80">{a.service.name}</p>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>
      )}

      <Dialog open={newBooking !== null} title="New booking" onClose={() => setNewBooking(null)}>
        {newBooking ? (
          <NewBookingForm
            key={`${newBooking.date}${newBooking.time}${newBooking.staffId ?? ''}`}
            prefill={newBooking}
            onDone={() => setNewBooking(null)}
          />
        ) : null}
      </Dialog>

      <Dialog open={opened !== null} title="Appointment" onClose={() => setOpenId(null)}>
        {opened ? (
          <ul>
            <AppointmentRow appointment={opened} />
          </ul>
        ) : null}
      </Dialog>
    </>
  );
};
