import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { Appointment, Availability, ClientBooking, Hold } from '@platform/contracts';
import { signBookingLink } from '@platform/secrets';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

/** Books a slot online the way the Client Portal does and returns the client's view of it. */
const bookOnline = async (clinic: Awaited<ReturnType<typeof setUpClinic>>, startsAt: string) => {
  const hold = await call<Hold>('/v1/public/holds', {
    tenant: clinic.slug,
    body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
  });
  const booking = await call<ClientBooking>('/v1/public/bookings', {
    tenant: clinic.slug,
    body: { holdId: hold.data.holdId, staffId: clinic.staffId, client },
  });
  expect(booking.status).toBe(201);
  return booking.data;
};

const open = (slug: string, id: string, key: string) =>
  call<ClientBooking>(`/v1/public/my-bookings/${id}?key=${key}`, { tenant: slug });

describe('Client Portal: my bookings', () => {
  it('gives the client a private link that opens only their booking', async () => {
    const clinic = await setUpClinic();
    const booking = await bookOnline(clinic, karachi(nextWeek(), '11:00'));
    expect(booking.linkKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(booking.canChange).toBe(true);

    const opened = await open(clinic.slug, booking.id, booking.linkKey);
    expect(opened.status).toBe(200);
    expect(opened.data).toMatchObject({ id: booking.id, status: 'confirmed', canChange: true });

    // A changed key, or the right key on another business, finds nothing.
    const wrongKey = (booking.linkKey.startsWith('A') ? 'B' : 'A') + booking.linkKey.slice(1);
    expect((await open(clinic.slug, booking.id, wrongKey)).status).toBe(404);
    const other = await setUpClinic();
    expect((await open(other.slug, booking.id, booking.linkKey)).status).toBe(404);
  });

  it('gives the booking as a calendar file phones can open', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const startsAt = karachi(date, '10:00');
    const booking = await bookOnline(clinic, startsAt);

    const response = await exports.default.fetch(
      `https://api.localhost/v1/public/my-bookings/${booking.id}/calendar.ics?key=${booking.linkKey}&tenant=${clinic.slug}`,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/calendar');
    const ics = await response.text();
    const stamp = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    expect(ics).toContain(`DTSTART:${stamp(startsAt)}`);
    expect(ics).toContain(`DTEND:${stamp(booking.endsAt)}`);
    expect(ics).toContain('BEGIN:VEVENT');
    expect(ics.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );

    const wrongKey = await exports.default.fetch(
      `https://api.localhost/v1/public/my-bookings/${booking.id}/calendar.ics?key=${'x'.repeat(booking.linkKey.length)}&tenant=${clinic.slug}`,
    );
    expect(wrongKey.status).not.toBe(200);
  });

  it('cancels a booking and frees the time', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const startsAt = karachi(date, '12:00');
    const booking = await bookOnline(clinic, startsAt);

    const cancelled = await call<ClientBooking>(`/v1/public/my-bookings/${booking.id}/cancel`, {
      tenant: clinic.slug,
      body: { key: booking.linkKey },
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.data).toMatchObject({ status: 'cancelled', canChange: false });

    const availability = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
      { tenant: clinic.slug },
    );
    expect(availability.data.slots.map((s) => s.startsAt)).toContain(startsAt);

    const again = await call(`/v1/public/my-bookings/${booking.id}/cancel`, {
      tenant: clinic.slug,
      body: { key: booking.linkKey },
    });
    expect(again.status).toBe(409);
  });

  it('moves a booking to a free time, including a slight shift that overlaps itself', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const booking = await bookOnline(clinic, karachi(date, '10:00'));

    // 10:30 overlaps the booking's own 10:00-11:00, which must not count as busy.
    const moved = await call<ClientBooking>(`/v1/public/my-bookings/${booking.id}/reschedule`, {
      tenant: clinic.slug,
      body: { key: booking.linkKey, startsAt: karachi(date, '10:30') },
    });
    expect(moved.status).toBe(200);
    expect(moved.data.startsAt).toBe(karachi(date, '10:30'));
    expect(moved.data.status).toBe('confirmed');

    const availability = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
      { tenant: clinic.slug },
    );
    const starts = availability.data.slots.map((s) => s.startsAt);
    expect(starts).toContain(karachi(date, '09:30')); // the old start is free again
    expect(starts).not.toContain(karachi(date, '10:30'));
  });

  it('refuses a time someone else already has, or outside working hours', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const mine = await bookOnline(clinic, karachi(date, '09:00'));
    await bookOnline(clinic, karachi(date, '14:00'));

    const taken = await call(`/v1/public/my-bookings/${mine.id}/reschedule`, {
      tenant: clinic.slug,
      body: { key: mine.linkKey, startsAt: karachi(date, '14:30') },
    });
    expect(taken.status).toBe(409);
    expect(taken.error?.code).toBe('SLOT_TAKEN');

    const closed = await call(`/v1/public/my-bookings/${mine.id}/reschedule`, {
      tenant: clinic.slug,
      body: { key: mine.linkKey, startsAt: karachi(date, '20:00') },
    });
    expect(closed.status).toBe(422);

    const unchanged = await open(clinic.slug, mine.id, mine.linkKey);
    expect(unchanged.data.startsAt).toBe(karachi(date, '09:00'));
  });

  it('stops changes inside the cancellation window', async () => {
    const clinic = await setUpClinic();
    // Reception books a visit in two hours; the default window is 24 hours.
    const soon = new Date(Math.ceil((Date.now() + 2 * 3_600_000) / 900_000) * 900_000);
    const walkIn = await call<Appointment>('/v1/appointments', {
      token: clinic.token,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: soon.toISOString(),
        client,
        allowOutsideHours: true,
      },
    });
    expect(walkIn.status).toBe(201);
    const key = await signBookingLink(walkIn.data.id, env.ENCRYPTION_KEY);

    const view = await open(clinic.slug, walkIn.data.id, key);
    expect(view.data.canChange).toBe(false);

    const cancel = await call(`/v1/public/my-bookings/${walkIn.data.id}/cancel`, {
      tenant: clinic.slug,
      body: { key },
    });
    expect(cancel.status).toBe(409);
    expect(cancel.error?.code).toBe('TOO_LATE_TO_CHANGE');
  });
});
