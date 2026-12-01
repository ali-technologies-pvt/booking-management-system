import { describe, expect, it } from 'vitest';
import type { Appointment, Availability, AvailabilityDays, Hold } from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

describe('online booking', () => {
  it('lists free slots inside working hours', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const result = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
      {
        tenant: clinic.slug,
      },
    );
    expect(result.status).toBe(200);
    expect(result.data.timezone).toBe('Asia/Karachi');
    // 9:00 to 16:00 every 15 minutes = 29 starts for a 60-minute service.
    expect(result.data.slots).toHaveLength(29);
    expect(result.data.slots[0]?.startsAt).toBe(karachi(date, '09:00'));
  });

  it('counts free times per day and finds the next free time', async () => {
    const clinic = await setUpClinic();
    const result = await call<AvailabilityDays>(
      `/v1/public/availability/days?serviceId=${clinic.serviceId}`,
      { tenant: clinic.slug },
    );
    expect(result.status).toBe(200);
    expect(result.data.days.length).toBeGreaterThan(28);
    const next = nextWeek();
    expect(result.data.days.find((d) => d.date === next)?.free).toBe(29);
    expect(result.data.nextFree).not.toBeNull();
    const open = result.data.days.find((d) => d.free > 0);
    expect(result.data.nextFree?.date).toBe(open?.date);
  });

  it('holds a slot, hides it from others, then books it', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const startsAt = karachi(date, '11:00');

    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
    });
    expect(hold.status).toBe(201);

    const availability = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
      { tenant: clinic.slug },
    );
    const starts = availability.data.slots.map((s) => s.startsAt);
    expect(starts).not.toContain(startsAt);
    expect(starts).not.toContain(karachi(date, '10:30')); // would overlap 11:00
    expect(starts).toContain(karachi(date, '10:00')); // ends exactly at 11:00

    const booking = await call<Appointment>('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: hold.data.holdId, staffId: clinic.staffId, client },
    });
    expect(booking.status).toBe(201);
    expect(booking.data.status).toBe('confirmed');
    expect(booking.data.startsAt).toBe(startsAt);
    expect(booking.data.priceMinor).toBe(1_500_000);
  });

  it('returns the same booking when the client retries (no double booking)', async () => {
    const clinic = await setUpClinic();
    const startsAt = karachi(nextWeek(), '12:00');
    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
    });
    const body = { holdId: hold.data.holdId, staffId: clinic.staffId, client };
    const first = await call<Appointment>('/v1/public/bookings', { tenant: clinic.slug, body });
    const second = await call<Appointment>('/v1/public/bookings', { tenant: clinic.slug, body });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.data.id).toBe(first.data.id);
  });

  it('gives a slot to exactly one of 20 clients who click at the same moment', async () => {
    const clinic = await setUpClinic();
    const startsAt = karachi(nextWeek(), '14:00');
    const attempts = await Promise.all(
      Array.from({ length: 20 }, () =>
        call<Hold>('/v1/public/holds', {
          tenant: clinic.slug,
          body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
        }),
      ),
    );
    const statuses = attempts.map((a) => a.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(19);
    expect(attempts.find((a) => a.status === 409)?.error?.code).toBe('SLOT_TAKEN');
  });

  it('refuses a time outside working hours', async () => {
    const clinic = await setUpClinic();
    const result = await call('/v1/public/holds', {
      tenant: clinic.slug,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: karachi(nextWeek(), '16:30'),
      },
    });
    expect(result.status).toBe(422);
    expect(result.error?.code).toBe('SLOT_OUTSIDE_HOURS');
  });

  it('frees the slot when the client releases the hold', async () => {
    const clinic = await setUpClinic();
    const startsAt = karachi(nextWeek(), '15:00');
    const body = { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt };
    const hold = await call<Hold>('/v1/public/holds', { tenant: clinic.slug, body });
    const released = await call(`/v1/public/holds/${hold.data.holdId}?staffId=${clinic.staffId}`, {
      tenant: clinic.slug,
      method: 'DELETE',
    });
    expect(released.status).toBe(204);
    const again = await call<Hold>('/v1/public/holds', { tenant: clinic.slug, body });
    expect(again.status).toBe(201);
  });

  it('explains when a hold does not exist', async () => {
    const clinic = await setUpClinic();
    const result = await call('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: '01JZ0000000000000000000000', staffId: clinic.staffId, client },
    });
    expect(result.status).toBe(410);
    expect(result.error?.code).toBe('HOLD_EXPIRED');
  });

  it('rejects a phone number that is not in international format', async () => {
    const clinic = await setUpClinic();
    const result = await call('/v1/public/bookings', {
      tenant: clinic.slug,
      body: {
        holdId: '01JZ0000000000000000000000',
        staffId: clinic.staffId,
        client: { ...client, phone: '03001234567' },
      },
    });
    expect(result.status).toBe(400);
  });
});

describe('front desk', () => {
  it('books a walk-in and refuses a second booking on top of it', async () => {
    const clinic = await setUpClinic();
    const startsAt = karachi(nextWeek(), '10:00');
    const body = { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt, client };

    const first = await call<Appointment>('/v1/appointments', { token: clinic.token, body });
    expect(first.status).toBe(201);

    const clash = await call('/v1/appointments', {
      token: clinic.token,
      body: { ...body, startsAt: karachi(nextWeek(), '10:30') },
    });
    expect(clash.status).toBe(409);
    expect(clash.error?.code).toBe('SLOT_TAKEN');
  });

  it('lets reception book outside hours only when asked to', async () => {
    const clinic = await setUpClinic();
    const body = {
      serviceId: clinic.serviceId,
      staffId: clinic.staffId,
      startsAt: karachi(nextWeek(), '08:00'),
      client,
    };
    expect((await call('/v1/appointments', { token: clinic.token, body })).status).toBe(422);
    expect(
      (
        await call('/v1/appointments', {
          token: clinic.token,
          body: { ...body, allowOutsideHours: true },
        })
      ).status,
    ).toBe(201);
  });

  it('lists the day and follows the allowed status changes', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    const created = await call<Appointment>('/v1/appointments', {
      token: clinic.token,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: karachi(date, '13:00'),
        client,
      },
    });

    const day = await call<Appointment[]>(
      `/v1/appointments?from=${karachi(date, '00:00')}&to=${karachi(date, '23:59')}`,
      { token: clinic.token },
    );
    expect(day.data.map((a) => a.id)).toEqual([created.data.id]);
    expect(day.data[0]?.client.name).toBe('Fatima Ali');

    const path = `/v1/appointments/${created.data.id}/status`;
    expect(
      (await call(path, { token: clinic.token, method: 'PATCH', body: { status: 'checked_in' } }))
        .status,
    ).toBe(200);
    expect(
      (await call(path, { token: clinic.token, method: 'PATCH', body: { status: 'completed' } }))
        .status,
    ).toBe(200);
    const undo = await call(path, {
      token: clinic.token,
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
    expect(undo.status).toBe(409);
    expect(undo.error?.code).toBe('INVALID_STATUS_CHANGE');
  });

  it('frees the time again when a booking is cancelled', async () => {
    const clinic = await setUpClinic();
    const body = {
      serviceId: clinic.serviceId,
      staffId: clinic.staffId,
      startsAt: karachi(nextWeek(), '09:00'),
      client,
    };
    const first = await call<Appointment>('/v1/appointments', { token: clinic.token, body });
    await call(`/v1/appointments/${first.data.id}/status`, {
      token: clinic.token,
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
    expect((await call('/v1/appointments', { token: clinic.token, body })).status).toBe(201);
  });

  it('keeps one client record per phone number', async () => {
    const clinic = await setUpClinic();
    const date = nextWeek();
    for (const time of ['09:00', '11:00']) {
      await call('/v1/appointments', {
        token: clinic.token,
        body: {
          serviceId: clinic.serviceId,
          staffId: clinic.staffId,
          startsAt: karachi(date, time),
          client,
        },
      });
    }
    const clients = await call<{ id: string }[]>('/v1/clients', { token: clinic.token });
    expect(clients.data).toHaveLength(1);
    const detail = await call<{ appointments: unknown[] }>(`/v1/clients/${clients.data[0]?.id}`, {
      token: clinic.token,
    });
    expect(detail.data.appointments).toHaveLength(2);
  });
});
