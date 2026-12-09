import { describe, expect, it } from 'vitest';
import { buildInsights, type InsightVisit } from '../src/modules/reports/insights.service';

const TZ = 'Europe/London';
const NOW = Date.UTC(2026, 11, 15, 9, 0); // Tuesday 15 December, 09:00 in London
const DAY = 86_400_000;
const HOUR = 3_600_000;

const visit = (over: Partial<InsightVisit>): InsightVisit => ({
  clientId: 'c1',
  staffId: 's1',
  startsAt: NOW - DAY,
  endsAt: NOW - DAY + HOUR,
  status: 'completed',
  source: 'online',
  priceMinor: 5000,
  ...over,
});

const base = {
  nowMs: NOW,
  timeZone: TZ,
  currency: 'GBP',
  staff: [{ id: 's1', name: 'Dr. Omar' }],
  // Works every day 09:00 to 17:00.
  hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    staffId: 's1',
    weekday,
    startMin: 9 * 60,
    endMin: 17 * 60,
  })),
  timeOff: [],
};

describe('dashboard insights', () => {
  it('compares this month with the same days of last month', () => {
    const insights = buildInsights({
      ...base,
      visits: [
        visit({ startsAt: NOW - DAY, priceMinor: 6000 }),
        visit({ startsAt: NOW - 2 * DAY, priceMinor: 4000, clientId: 'c2' }),
        visit({ startsAt: NOW - 31 * DAY, priceMinor: 3000 }), // 14 November: counts as last month
        visit({ startsAt: NOW - 25 * DAY, priceMinor: 9999 }), // 20 November: after the same point, left out
        visit({ startsAt: NOW - 3 * DAY, status: 'cancelled' }),
      ],
      clients: [
        { id: 'c1', name: 'Sara Khan', createdAt: NOW - 200 * DAY, marketingConsent: true },
        { id: 'c2', name: 'Ali Raza', createdAt: NOW - 5 * DAY, marketingConsent: false },
      ],
    });
    expect(insights.month).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-15',
      earnedMinor: { current: 10000, previous: 3000 },
      visits: { current: 2, previous: 1 },
      newClients: { current: 1, previous: 0 },
      averageMinor: { current: 5000, previous: 3000 },
    });
    expect(insights.clients.top[0]).toMatchObject({ clientId: 'c1', visits: 3, spentMinor: 18999 });
  });

  it('works out how full the week ahead is and suggests filling it', () => {
    const tomorrow10 = Date.UTC(2026, 11, 16, 10, 0);
    const insights = buildInsights({
      ...base,
      visits: [visit({ startsAt: tomorrow10, endsAt: tomorrow10 + 4 * HOUR, status: 'confirmed' })],
      clients: [],
      timeOff: [
        { staffId: 's1', startsAt: Date.UTC(2026, 11, 17, 0), endsAt: Date.UTC(2026, 11, 18, 0) },
      ],
    });
    // 7 days of 8 hours, minus a day off.
    expect(insights.weekAhead.openMinutes).toBe(6 * 8 * 60);
    expect(insights.weekAhead.bookedMinutes).toBe(240);
    expect(insights.weekAhead.fill).toBe(8);
    expect(insights.weekAhead.days[2]?.openMinutes).toBe(0);
    expect(insights.tips.map((t) => t.kind)).toContain('fill_week');
  });

  it('finds clients due back and the busiest times', () => {
    const insights = buildInsights({
      ...base,
      visits: [
        ...['a', 'b', 'c'].map((id) => visit({ clientId: id, startsAt: NOW - 100 * DAY })),
        visit({ clientId: 'd', startsAt: NOW - 100 * DAY }),
        visit({ clientId: 'd', startsAt: NOW + 2 * DAY, status: 'confirmed' }),
      ],
      clients: ['a', 'b', 'c', 'd'].map((id) => ({
        id,
        name: id,
        createdAt: NOW - 300 * DAY,
        marketingConsent: true,
      })),
    });
    expect(insights.clients.dueBack).toBe(3);
    expect(insights.tips[0]?.kind).toBe('win_back');
    expect(insights.heatmap).toEqual([]);
  });
});
