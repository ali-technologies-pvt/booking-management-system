import clsx from 'clsx';
import type { Appointment, AppointmentStatus } from '@platform/contracts';
import { formatTime } from '@platform/sdk';
import { useBusiness } from '../../app/business';

/** How each booking looks on the Today hero card. Cancelled and missed visits are left off. */
const blockStyle: Partial<Record<AppointmentStatus, string>> = {
  confirmed: 'bg-brand text-on-brand',
  checked_in: 'bg-brand-accent text-on-accent',
  completed: 'bg-surface-muted text-ink-muted',
  pending_payment: 'border-2 border-dashed border-brand/70 text-brand-ink',
};

const legend: { status: AppointmentStatus; label: string; swatch: string }[] = [
  { status: 'confirmed', label: 'Booked', swatch: 'bg-brand' },
  { status: 'checked_in', label: 'In the clinic', swatch: 'bg-brand-accent' },
  { status: 'completed', label: 'Done', swatch: 'bg-surface-muted ring-1 ring-line' },
  {
    status: 'pending_payment',
    label: 'Awaiting payment',
    swatch: 'border-2 border-dashed border-brand',
  },
];

/**
 * The whole day at a glance: one lane per practitioner, every visit as a block, and a line
 * for the time right now. Sits on the hero card of the Today screen.
 */
export const DayTimeline = ({
  appointments,
  dayStartMs,
  now,
}: {
  appointments: Appointment[];
  dayStartMs: number;
  now: number;
}) => {
  const business = useBusiness();
  const visible = appointments.filter((a) => blockStyle[a.status]);
  const minute = (iso: string) => (Date.parse(iso) - dayStartMs) / 60_000;

  const earliest = Math.min(9 * 60, ...visible.map((a) => minute(a.startsAt)));
  const latest = Math.max(18 * 60, ...visible.map((a) => minute(a.endsAt)));
  const from = Math.max(0, Math.floor(earliest / 60) * 60);
  const to = Math.min(24 * 60, Math.ceil(latest / 60) * 60);
  const span = to - from;
  const pct = (m: number) => ((m - from) / span) * 100;
  const hours: number[] = [];
  for (let m = from; m <= to; m += 60) hours.push(m);
  const step = hours.length > 12 ? 2 : 1;

  const lanes = new Map<string, { name: string; items: Appointment[] }>();
  for (const a of visible) {
    const lane = lanes.get(a.staff.id) ?? { name: a.staff.displayName, items: [] };
    lane.items.push(a);
    lanes.set(a.staff.id, lane);
  }
  const nowMin = (now - dayStartMs) / 60_000;
  const showNow = nowMin >= from && nowMin <= to;

  if (lanes.size === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-sm text-ink-muted">
        No visits on the books for today yet. New bookings appear here the moment they are made.
      </p>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-[96px_1fr] gap-x-3 sm:grid-cols-[132px_1fr]">
        <span />
        <div className="relative mb-2 h-4 text-[11px] text-ink-faint">
          {hours.map((m, i) =>
            i % step === 0 ? (
              <span
                key={m}
                className="num absolute -translate-x-1/2"
                style={{ left: `${pct(m)}%` }}
              >
                {String(Math.floor(m / 60) % 24).padStart(2, '0')}
              </span>
            ) : null,
          )}
        </div>

        {[...lanes.entries()].map(([id, lane], laneIndex) => (
          <div key={id} className="contents">
            <p className="flex h-11 items-center truncate text-[13px] font-medium text-ink">
              {lane.name}
            </p>
            <div className="relative h-11 border-t border-line">
              {hours.map((m) => (
                <span
                  key={m}
                  className="absolute inset-y-0 border-l border-line/60"
                  style={{ left: `${pct(m)}%` }}
                />
              ))}
              {lane.items.map((a, i) => {
                const start = minute(a.startsAt);
                const end = minute(a.endsAt);
                const time = formatTime(a.startsAt, business.timezone, business.country);
                return (
                  <div
                    key={a.id}
                    title={`${time} ${a.client.name}, ${a.service.name}`}
                    className={clsx(
                      'absolute top-1.5 bottom-1.5 flex origin-left items-center overflow-hidden rounded-md px-2 text-[11px] leading-tight font-semibold animate-grow-x',
                      blockStyle[a.status],
                    )}
                    style={{
                      left: `calc(${pct(start)}% + 1px)`,
                      width: `calc(${((end - start) / span) * 100}% - 2px)`,
                      animationDelay: `${200 + laneIndex * 90 + i * 35}ms`,
                    }}
                  >
                    <span className="truncate">{a.client.name.split(' ')[0]}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <span />
        <div className="relative h-0">
          {showNow ? (
            <div
              className="pointer-events-none absolute bottom-0 flex flex-col items-center"
              style={{ left: `${pct(nowMin)}%`, height: `${lanes.size * 44 + 8}px` }}
            >
              <span className="size-2.5 -translate-y-1 rounded-full bg-bad [animation:pulse-dot_1.8s_ease-out_infinite]" />
              <span className="w-0.5 flex-1 -translate-y-1 bg-bad" />
            </div>
          ) : null}
        </div>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-muted">
        {legend.map((item) => (
          <li key={item.status} className="flex items-center gap-2">
            <span className={clsx('h-2.5 w-5 rounded-sm', item.swatch)} />
            {item.label}
          </li>
        ))}
        {showNow ? (
          <li className="flex items-center gap-2">
            <span className="h-3 w-0.5 bg-bad" />
            Now
          </li>
        ) : null}
      </ul>
    </div>
  );
};
