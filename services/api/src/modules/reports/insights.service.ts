import { and, eq, gte, inArray, lt } from 'drizzle-orm';
import { addDays, localDateAt, localPartsAt, localToUtc, weekdayOf } from '@platform/scheduling';
import type { Insights, InsightTip } from '@platform/contracts';
import {
  appointments,
  clients,
  staff,
  staffHours,
  staffTimeOff,
  type Database,
} from '@platform/db';

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const COUNTED = new Set(['confirmed', 'checked_in', 'completed']);
const BUSY = new Set(['confirmed', 'checked_in', 'completed', 'pending_payment']);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface InsightVisit {
  clientId: string;
  staffId: string;
  startsAt: number;
  endsAt: number;
  status: string;
  source: string;
  priceMinor: number;
}

export interface InsightInput {
  nowMs: number;
  timeZone: string;
  currency: string;
  visits: readonly InsightVisit[];
  clients: readonly { id: string; name: string; createdAt: number; marketingConsent: boolean }[];
  staff: readonly { id: string; name: string }[];
  hours: readonly { staffId: string; weekday: number; startMin: number; endMin: number }[];
  timeOff: readonly { staffId: string; startsAt: number; endsAt: number }[];
}

const overlap = (a0: number, a1: number, b0: number, b1: number) =>
  Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

const pct = (part: number, whole: number) =>
  whole === 0 ? null : Math.round((part / whole) * 100);

const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The dashboard insights from already-loaded rows. Pure, so it is easy to test. */
export const buildInsights = (input: InsightInput): Insights => {
  const { nowMs, timeZone } = input;
  const today = localDateAt(nowMs, timeZone);
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];

  // This month so far against the same days of last month.
  const monthFrom = `${today.slice(0, 8)}01`;
  const prevYear = m === 1 ? y - 1 : y;
  const prevMonth = m === 1 ? 12 : m - 1;
  const prevFrom = `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`;
  const prevDays = Math.min(d, daysInMonth(prevYear, prevMonth));
  const cur = { start: localToUtc(monthFrom, 0, timeZone), end: nowMs };
  const prevStart = localToUtc(prevFrom, 0, timeZone);
  const prev = {
    start: prevStart,
    end: Math.min(
      localToUtc(addDays(prevFrom, prevDays), 0, timeZone),
      prevStart + (nowMs - cur.start),
    ),
  };
  const done = input.visits.filter((v) => COUNTED.has(v.status) && v.startsAt <= nowMs);
  const sumIn = (range: { start: number; end: number }) => {
    const inRange = done.filter((v) => v.startsAt >= range.start && v.startsAt < range.end);
    const earned = inRange.reduce((sum, v) => sum + v.priceMinor, 0);
    return { visits: inRange.length, earned };
  };
  const now = sumIn(cur);
  const before = sumIn(prev);
  const joined = (range: { start: number; end: number }) =>
    input.clients.filter((c) => c.createdAt >= range.start && c.createdAt < range.end).length;

  // The week ahead: minutes booked inside working hours, against the working hours.
  const days: Insights['weekAhead']['days'] = [];
  const perStaff = new Map(input.staff.map((s) => [s.id, { booked: 0, open: 0 }]));
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(today, i);
    const weekday = weekdayOf(date);
    let dayBooked = 0;
    let dayOpen = 0;
    for (const member of input.staff) {
      const windows = input.hours
        .filter((h) => h.staffId === member.id && h.weekday === weekday)
        .map((h) => ({
          start: Math.max(localToUtc(date, h.startMin, timeZone), i === 0 ? nowMs : 0),
          end: localToUtc(date, h.endMin, timeZone),
        }))
        .filter((w) => w.end > w.start);
      const off = input.timeOff.filter((t) => t.staffId === member.id);
      const visits = input.visits.filter((v) => v.staffId === member.id && BUSY.has(v.status));
      for (const w of windows) {
        const away = off.reduce((sum, t) => sum + overlap(w.start, w.end, t.startsAt, t.endsAt), 0);
        const open = Math.max(0, w.end - w.start - away);
        const booked = Math.min(
          open,
          visits.reduce((sum, v) => sum + overlap(w.start, w.end, v.startsAt, v.endsAt), 0),
        );
        dayOpen += open;
        dayBooked += booked;
        const totals = perStaff.get(member.id);
        if (totals) {
          totals.open += open;
          totals.booked += booked;
        }
      }
    }
    days.push({
      date,
      bookedMinutes: Math.round(dayBooked / MINUTE_MS),
      openMinutes: Math.round(dayOpen / MINUTE_MS),
    });
  }
  const bookedMinutes = days.reduce((sum, x) => sum + x.bookedMinutes, 0);
  const openMinutes = days.reduce((sum, x) => sum + x.openMinutes, 0);

  // Busiest times over the last 90 days.
  const since90 = nowMs - 90 * DAY_MS;
  const recent = done.filter((v) => v.startsAt >= since90);
  const cells = new Map<string, Insights['heatmap'][number]>();
  for (const v of recent) {
    const weekday = weekdayOf(localDateAt(v.startsAt, timeZone));
    const { hour } = localPartsAt(v.startsAt, timeZone);
    const key = `${weekday}:${hour}`;
    const cell = cells.get(key) ?? { weekday, hour, visits: 0 };
    cell.visits += 1;
    cells.set(key, cell);
  }

  // Clients: who comes back, who spends the most, who is due a visit.
  const byClient = new Map<string, InsightVisit[]>();
  for (const v of done) byClient.set(v.clientId, [...(byClient.get(v.clientId) ?? []), v]);
  const returning = recent.filter((v) =>
    (byClient.get(v.clientId) ?? []).some((other) => other.startsAt < v.startsAt),
  ).length;
  const names = new Map(input.clients.map((c) => [c.id, c]));
  const top = [...byClient.entries()]
    .map(([clientId, list]) => ({
      clientId,
      name: names.get(clientId)?.name ?? 'Client',
      visits: list.length,
      spentMinor: list.reduce((sum, v) => sum + v.priceMinor, 0),
      lastVisit: localDateAt(Math.max(...list.map((v) => v.startsAt)), timeZone),
    }))
    .sort((a, b) => b.spentMinor - a.spentMinor || b.visits - a.visits)
    .slice(0, 5);
  const upcoming = new Set(
    input.visits.filter((v) => v.startsAt > nowMs && BUSY.has(v.status)).map((v) => v.clientId),
  );
  const due = [...byClient.entries()].filter(([clientId, list]) => {
    const last = Math.max(...list.map((v) => v.startsAt));
    return last < nowMs - 60 * DAY_MS && !upcoming.has(clientId);
  });
  const dueReachable = due.filter(([clientId]) => names.get(clientId)?.marketingConsent).length;

  const insights: Omit<Insights, 'tips'> = {
    currency: input.currency,
    month: {
      from: monthFrom,
      to: today,
      earnedMinor: { current: now.earned, previous: before.earned },
      visits: { current: now.visits, previous: before.visits },
      newClients: { current: joined(cur), previous: joined(prev) },
      averageMinor: {
        current: now.visits ? Math.round(now.earned / now.visits) : 0,
        previous: before.visits ? Math.round(before.earned / before.visits) : 0,
      },
    },
    weekAhead: {
      bookedMinutes,
      openMinutes,
      fill: pct(bookedMinutes, openMinutes),
      days,
      staff: input.staff.map((s) => {
        const totals = perStaff.get(s.id) ?? { booked: 0, open: 0 };
        return { staffId: s.id, name: s.name, fill: pct(totals.booked, totals.open) };
      }),
    },
    heatmap: [...cells.values()].sort((a, b) => a.weekday - b.weekday || a.hour - b.hour),
    clients: {
      returningShare: pct(returning, recent.length),
      top,
      dueBack: due.length,
      dueBackReachable: dueReachable,
    },
  };
  return { ...insights, tips: tipsFor(insights, input) };
};

/** Up to three things worth doing, most useful first. */
const tipsFor = (data: Omit<Insights, 'tips'>, input: InsightInput): InsightTip[] => {
  const tips: InsightTip[] = [];
  const { nowMs } = input;
  const reachable = data.clients.dueBackReachable;
  if (reachable >= 3) {
    tips.push({
      kind: 'win_back',
      title: `${reachable} clients are due a visit`,
      body: 'They haven’t been in for over two months and said yes to offers. A friendly note often brings them back.',
      action: { label: 'Send “We miss you”', to: '/campaigns' },
    });
  }
  const fill = data.weekAhead.fill;
  if (fill !== null && fill < 50) {
    tips.push({
      kind: 'fill_week',
      title: `The week ahead is ${fill}% full`,
      body: 'There is room in the diary. A short offer to your regulars fills gaps fast.',
      action: { label: 'Send an offer', to: '/campaigns' },
    });
  }
  const month = input.visits.filter(
    (v) => v.startsAt >= nowMs - 30 * DAY_MS && v.startsAt <= nowMs,
  );
  const missed = month.filter((v) => v.status === 'no_show').length;
  const finished = month.filter(
    (v) => v.status === 'no_show' || v.status === 'completed' || v.status === 'checked_in',
  ).length;
  const missedShare = pct(missed, finished);
  if (missed >= 2 && missedShare !== null && missedShare >= 10) {
    tips.push({
      kind: 'no_shows',
      title: `${missedShare}% of visits were missed this month`,
      body: 'Asking for a small deposit when clients book online cuts no-shows sharply.',
      action: { label: 'Add deposits', to: '/services' },
    });
  }
  const recent = input.visits.filter(
    (v) => COUNTED.has(v.status) && v.startsAt >= nowMs - 90 * DAY_MS && v.startsAt <= nowMs,
  );
  if (recent.length >= 20) {
    const worked = new Set(input.hours.map((h) => h.weekday));
    const perDay = [...worked].map((weekday) => ({
      weekday,
      visits: data.heatmap.filter((c) => c.weekday === weekday).reduce((s, c) => s + c.visits, 0),
    }));
    const quietest = perDay.sort((a, b) => a.visits - b.visits)[0];
    const average = recent.length / Math.max(1, worked.size);
    if (quietest && quietest.visits < average * 0.6) {
      tips.push({
        kind: 'quiet_time',
        title: `${WEEKDAYS[quietest.weekday]}s are your quietest day`,
        body: `A ${WEEKDAYS[quietest.weekday]}-only offer is a simple way to even out the week.`,
        action: { label: 'Plan an offer', to: '/campaigns' },
      });
    }
  }
  const online = recent.filter((v) => v.source === 'online').length;
  const onlineShare = pct(online, recent.length);
  if (recent.length >= 10 && onlineShare !== null && onlineShare < 40) {
    tips.push({
      kind: 'go_online',
      title: `Only ${onlineShare}% of bookings are made online`,
      body: 'Put your booking link in your Instagram bio and WhatsApp status so clients can book any time.',
      action: { label: 'Get your link', to: '/settings' },
    });
  }
  const today = localDateAt(nowMs, input.timeZone);
  if (data.month.newClients.current === 0 && Number(today.slice(8)) >= 7) {
    tips.push({
      kind: 'new_clients',
      title: 'No new clients yet this month',
      body: 'Photos, a short story and your team on your profile help new clients choose you.',
      action: { label: 'Polish your profile', to: '/profile' },
    });
  }
  return tips.slice(0, 3);
};

/** Loads a year of visits plus the team's hours, then builds the insights. */
export const loadInsights = async (
  db: Database,
  business: { tenantId: string; timeZone: string; currency: string; branchIds?: string[] | null },
  nowMs = Date.now(),
): Promise<Insights> => {
  const { tenantId } = business;
  const scope = business.branchIds ?? null;
  if (scope && scope.length === 0) scope.push('none');
  const [visits, people, team, hours, timeOff] = await Promise.all([
    db
      .select({
        clientId: appointments.clientId,
        staffId: appointments.staffId,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        source: appointments.source,
        priceMinor: appointments.priceMinor,
        currency: appointments.currency,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.tenantId, tenantId),
          scope ? inArray(appointments.branchId, scope) : undefined,
          gte(appointments.startsAt, nowMs - 366 * DAY_MS),
          lt(appointments.startsAt, nowMs + 8 * DAY_MS),
        ),
      )
      .all(),
    db
      .select({
        id: clients.id,
        name: clients.name,
        createdAt: clients.createdAt,
        marketingConsent: clients.marketingConsent,
      })
      .from(clients)
      .where(eq(clients.tenantId, tenantId))
      .all(),
    db
      .select({ id: staff.id, name: staff.displayName })
      .from(staff)
      .where(
        and(
          eq(staff.tenantId, tenantId),
          eq(staff.active, true),
          scope ? inArray(staff.branchId, scope) : undefined,
        ),
      )
      .all(),
    db
      .select({
        staffId: staffHours.staffId,
        weekday: staffHours.weekday,
        startMin: staffHours.startMin,
        endMin: staffHours.endMin,
      })
      .from(staffHours)
      .where(eq(staffHours.tenantId, tenantId))
      .all(),
    db
      .select({
        staffId: staffTimeOff.staffId,
        startsAt: staffTimeOff.startsAt,
        endsAt: staffTimeOff.endsAt,
      })
      .from(staffTimeOff)
      .where(
        and(
          eq(staffTimeOff.tenantId, tenantId),
          lt(staffTimeOff.startsAt, nowMs + 8 * DAY_MS),
          gte(staffTimeOff.endsAt, nowMs),
        ),
      )
      .all(),
  ]);
  return buildInsights({
    nowMs,
    timeZone: business.timeZone,
    currency: business.currency,
    // Money in another branch currency is not added to this one.
    visits: visits.map(({ currency, ...v }) =>
      currency === business.currency ? v : { ...v, priceMinor: 0 },
    ),
    clients: people,
    staff: team,
    hours,
    timeOff,
  });
};
