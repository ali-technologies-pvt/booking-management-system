import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { Appointment, Staff } from '@platform/contracts';
import { localPartsAt, weekdayOf } from '@platform/scheduling';
import { addDaysTo, formatDay, formatTime, minutesToClock, todayIn } from '@platform/sdk';
import { Button, Card, EmptyState, PageHeader, Skeleton } from '@platform/ui';
import { useBusiness } from '../../app/business';
import { useSignedIn } from '../../app/session';
import { Dialog } from '../../components/dialog';
import { AppointmentRow, statusLabel } from '../today/appointment-row';
import { dayRange } from '../today/day-range';
import { useNow } from '../../lib/use-now';
import { NewBookingForm, type BookingPrefill } from './new-booking-form';

const PX_PER_MIN = 1.2;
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
  pending_payment: 'bg-warn-soft ring-warn/40',
  confirmed: 'bg-brand-soft ring-brand/40',
  checked_in: 'bg-good-soft ring-good/40',
  completed: 'bg-surface-muted ring-line',
  cancelled: 'bg-bad-soft ring-bad/30 opacity-60 line-through',
  no_show: 'bg-bad-soft ring-bad/30 opacity-60',
};

/** One column per team member, so reception sees the whole day at a glance. */
export const CalendarPage = () => {
  const { api } = useSignedIn();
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

  const columns = (staff.data ?? []).filter(
    (s) => s.active || (appointments.data ?? []).some((a) => a.staff.id === s.id),
  );
  const list = appointments.data ?? [];
  const view = visibleWindow(columns, weekdayOf(date), list, business.timezone);
  const hours = Array.from({ length: (view.end - view.start) / 60 }, (_, i) => view.start + i * 60);
  const height = (view.end - view.start) * PX_PER_MIN;
  const opened = list.find((a) => a.id === openId) ?? null;

  const dayLabel = formatDay(range.from, business.timezone, business.country);
  const nowMin =
    date === today ? minuteOfDay(new Date(now).toISOString(), business.timezone) : null;

  return (
    <>
      <PageHeader
        title="Calendar"
        subtitle={date === today ? `Today, ${dayLabel}` : dayLabel}
        actions={
          <Button
            icon={<Plus className="size-4" />}
            onClick={() => setNewBooking({ date, time: '10:00' })}
          >
            New booking
          </Button>
        }
      />

      <div className="mb-4 flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          aria-label="Previous day"
          icon={<ChevronLeft className="size-4" />}
          onClick={() => setDate(addDaysTo(date, -1))}
        />
        <Button
          size="sm"
          variant="secondary"
          onClick={() => setDate(today)}
          disabled={date === today}
        >
          Today
        </Button>
        <Button
          size="sm"
          variant="secondary"
          aria-label="Next day"
          icon={<ChevronRight className="size-4" />}
          onClick={() => setDate(addDaysTo(date, 1))}
        />
        <input
          type="date"
          aria-label="Pick a date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          className="ml-auto rounded-lg bg-surface px-3 py-1.5 text-sm text-ink ring-1 ring-line"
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
        <Card className="overflow-x-auto p-0">
          <div
            className="grid min-w-fit"
            style={{ gridTemplateColumns: `56px repeat(${columns.length}, minmax(180px, 1fr))` }}
          >
            <div className="sticky left-0 z-10 border-b border-line/70 bg-surface" />
            {columns.map((member) => (
              <div
                key={member.id}
                className="truncate border-b border-l border-line/70 px-3 py-3 text-sm font-semibold text-ink"
              >
                {member.displayName}
              </div>
            ))}

            <div className="sticky left-0 z-10 bg-surface" style={{ height }}>
              {hours.map((h) => (
                <div
                  key={h}
                  className={`absolute right-2 text-[11px] text-ink-faint ${h > view.start ? '-translate-y-2' : 'pt-1'}`}
                  style={{ top: (h - view.start) * PX_PER_MIN }}
                >
                  {minutesToClock(h)}
                </div>
              ))}
            </div>

            {columns.map((member) => {
              const mine = list.filter((a) => a.staff.id === member.id);
              const working = member.workingHours.filter((h) => h.weekday === weekdayOf(date));
              return (
                <div
                  key={member.id}
                  className="relative cursor-copy border-l border-line/70 bg-surface-muted/60"
                  style={{ height }}
                  onClick={(event) => {
                    const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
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
                      className="pointer-events-none absolute inset-x-0 z-[5] h-0.5 bg-bad"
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
                        className={`absolute inset-x-1 z-[6] overflow-hidden rounded-xl px-2.5 py-1.5 text-left ring-1 transition hover:shadow-card ${blockTone[a.status] ?? ''}`}
                        style={{ top, height: blockHeight }}
                        title={`${a.client.name}, ${a.service.name}, ${statusLabel[a.status].label}`}
                      >
                        <p className="truncate text-xs font-semibold text-ink">
                          {formatTime(a.startsAt, business.timezone, business.country)} ·{' '}
                          {a.client.name}
                        </p>
                        <p className="truncate text-xs text-ink-muted">{a.service.name}</p>
                      </button>
                    );
                  })}
                </div>
              );
            })}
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
