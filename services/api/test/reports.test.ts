import { describe, expect, it } from 'vitest';
import type { ClientBooking, Hold, Report } from '@platform/contracts';
import { buildReport, type ReportRow } from '../src/modules/reports/reports.service';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const row = (overrides: Partial<ReportRow>): ReportRow => ({
  startsAt: Date.UTC(2026, 11, 1, 6, 0),
  status: 'completed',
  source: 'online',
  priceMinor: 1000,
  discountMinor: 0,
  promoCode: null,
  serviceId: 'S1',
  serviceName: 'Facial',
  staffId: 'P1',
  staffName: 'Dr. Sara',
  branchId: 'B1',
  currency: 'PKR',
  ...overrides,
});

const build = (rows: ReportRow[], from = '2026-12-01', to = '2026-12-03') =>
  buildReport(rows, {
    query: { from, to },
    timeZone: 'Asia/Karachi',
    currency: 'PKR',
    newClients: 2,
  });

describe('buildReport', () => {
  it('counts money and visits by what happened to them', () => {
    const report = build([
      row({ status: 'completed', priceMinor: 1000 }),
      row({ status: 'checked_in', priceMinor: 500, source: 'dashboard' }),
      row({ status: 'confirmed', priceMinor: 2000, discountMinor: 200, promoCode: 'SAVE' }),
      row({ status: 'cancelled', priceMinor: 9999 }),
      row({ status: 'pending_payment', priceMinor: 9999 }),
      row({ status: 'no_show', priceMinor: 9999 }),
    ]);
    expect(report.totals).toMatchObject({
      bookings: 3,
      completed: 1,
      cancelled: 1,
      noShows: 1,
      earnedMinor: 1500,
      upcomingMinor: 2000,
      discountsMinor: 200,
      newClients: 2,
    });
    // One missed visit out of three that were due: completed, checked in, no-show.
    expect(report.totals.noShowRate).toBe(33.3);
    expect(report.totals.onlineShare).toBe(66.7);
    expect(report.promos).toEqual([{ code: 'SAVE', uses: 1, discountMinor: 200 }]);
  });

  it('has a row for every day, in the business’s own time, and ranks services by money', () => {
    // 21:30 UTC on 1 Dec is already 2 Dec in Karachi.
    const report = build([
      row({ startsAt: Date.UTC(2026, 11, 1, 21, 30), priceMinor: 300 }),
      row({ serviceId: 'S2', serviceName: 'Peel', priceMinor: 900 }),
    ]);
    expect(report.daily.map((d) => [d.date, d.bookings])).toEqual([
      ['2026-12-01', 1],
      ['2026-12-02', 1],
      ['2026-12-03', 0],
    ]);
    expect(report.services.map((s) => s.name)).toEqual(['Peel', 'Facial']);
  });

  it('gives no rates when there is nothing to divide by', () => {
    const report = build([]);
    expect(report.totals.noShowRate).toBeNull();
    expect(report.totals.onlineShare).toBeNull();
  });
});

describe('GET /v1/reports', () => {
  it('reports the clinic’s bookings and is limited to owners and managers', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: karachi(date, '10:00'),
      },
    });
    const booked = await call<ClientBooking>('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: hold.data.holdId, staffId: clinic.staffId, client },
    });
    expect(booked.status).toBe(201);

    // Starts yesterday, so the client created just now falls inside the range.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const report = await call<Report>(`/v1/reports?from=${yesterday}&to=${date}`, {
      token: clinic.token,
    });
    expect(report.status).toBe(200);
    expect(report.data.totals).toMatchObject({
      bookings: 1,
      upcomingMinor: 1_500_000,
      earnedMinor: 0,
      newClients: 1,
    });
    expect(report.data.team).toMatchObject([{ name: 'Dr. Sara', bookings: 1 }]);
    expect(report.data.currency).toBe('PKR');

    // Another business sees none of it.
    const other = await setUpClinic();
    const empty = await call<Report>(`/v1/reports?from=${date}&to=${date}`, { token: other.token });
    expect(empty.data.totals.bookings).toBe(0);

    expect((await call(`/v1/reports?from=${date}&to=${date}`)).status).toBe(401);
    expect(
      (await call(`/v1/reports?from=${date}&to=2020-01-01`, { token: clinic.token })).status,
    ).toBe(400);
    expect(
      (await call('/v1/reports?from=2024-01-01&to=2026-01-01', { token: clinic.token })).status,
    ).toBe(400);
  });
});
