import { describe, expect, it } from 'vitest';
import type {
  Appointment,
  Availability,
  Branch,
  Hold,
  MyPlan,
  PublicBranch,
  Report,
  Service,
  Session,
  Staff,
  TeamLoginCreated,
} from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const branchBody = (overrides: Record<string, unknown> = {}) => ({
  name: 'DHA Lahore',
  address: '12 Main Boulevard, Phase 5',
  city: 'Lahore',
  region: 'Punjab',
  country: 'PK',
  timezone: 'Asia/Karachi',
  currency: 'PKR',
  phone: '+924235000000',
  openingHours: [],
  ...overrides,
});

const allDay = Array.from({ length: 7 }, (_, weekday) => ({
  weekday,
  startMin: 9 * 60,
  endMin: 17 * 60,
}));

/** A clinic with a second branch that has its own practitioner who also does the service. */
const twoBranches = async (overrides: Record<string, unknown> = {}) => {
  const clinic = await setUpClinic();
  const branch = await call<Branch>('/v1/branches', {
    token: clinic.token,
    body: branchBody(overrides),
  });
  expect(branch.status).toBe(201);
  const doctor = await call<Staff>('/v1/staff', {
    token: clinic.token,
    body: { displayName: 'Dr. Bilal', title: 'Dermatologist', branchId: branch.data.id },
  });
  await call(`/v1/staff/${doctor.data.id}/hours`, {
    token: clinic.token,
    method: 'PUT',
    body: { hours: allDay },
  });
  await call(`/v1/services/${clinic.serviceId}`, {
    token: clinic.token,
    method: 'PUT',
    body: {
      name: 'HydraFacial',
      durationMin: 60,
      priceMinor: 1_500_000,
      staffIds: [clinic.staffId, doctor.data.id],
    },
  });
  return { ...clinic, branch: branch.data, doctorId: doctor.data.id };
};

describe('branches', () => {
  it('opens a branch, lists it publicly and puts new team members there', async () => {
    const clinic = await twoBranches();
    const list = await call<Branch[]>('/v1/branches', { token: clinic.token });
    expect(list.data).toHaveLength(2);
    expect(list.data[0]?.isDefault).toBe(true);
    expect(list.data[1]).toMatchObject({ name: 'DHA Lahore', city: 'Lahore', staffCount: 1 });

    const open = await call<PublicBranch[]>('/v1/public/branches', { tenant: clinic.slug });
    expect(open.data.map((b) => b.name)).toContain('DHA Lahore');
    expect(open.data[1]).not.toHaveProperty('smsFrom');

    // Picking the branch in the switcher narrows the team to it.
    const team = await call<Staff[]>('/v1/staff', {
      token: clinic.token,
      branch: clinic.branch.id,
    });
    expect(team.data.map((s) => s.id)).toEqual([clinic.doctorId]);
  });

  it('books at the chosen branch with its own price and currency', async () => {
    const clinic = await twoBranches({ currency: 'GBP', timezone: 'Europe/London', country: 'GB' });
    // A London branch charges in pounds, so the service needs a price there to be offered.
    let at = await call<Service[]>(`/v1/public/services?branchId=${clinic.branch.id}`, {
      tenant: clinic.slug,
    });
    expect(at.data).toHaveLength(0);

    await call(`/v1/services/${clinic.serviceId}/branches`, {
      token: clinic.token,
      method: 'PUT',
      body: { branches: [{ branchId: clinic.branch.id, offered: true, priceMinor: 9_900 }] },
    });
    at = await call<Service[]>(`/v1/public/services?branchId=${clinic.branch.id}`, {
      tenant: clinic.slug,
    });
    expect(at.data[0]).toMatchObject({ priceMinor: 9_900, currency: 'GBP' });
    expect(at.data[0]?.staffIds).toEqual([clinic.doctorId]);

    const date = nextWeek();
    const free = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}&branchId=${clinic.branch.id}`,
      { tenant: clinic.slug },
    );
    expect(free.data.timezone).toBe('Europe/London');
    expect(free.data.slots.every((s) => s.staffId === clinic.doctorId)).toBe(true);
    const slot = free.data.slots[0];
    if (!slot) throw new Error('no slot');

    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: { serviceId: clinic.serviceId, staffId: clinic.doctorId, startsAt: slot.startsAt },
    });
    const booked = await call<Appointment>('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: hold.data.holdId, staffId: clinic.doctorId, client },
    });
    expect(booked.status).toBe(201);
    expect(booked.data).toMatchObject({ priceMinor: 9_900, currency: 'GBP' });
    expect(booked.data.branch?.id).toBe(clinic.branch.id);

    // The consolidated report keeps pounds apart from rupees; the branch row has them.
    const report = await call<Report>(`/v1/reports?from=${date}&to=${date}`, {
      token: clinic.token,
    });
    expect(report.data.mixedCurrency).toBe(true);
    expect(report.data.totals.upcomingMinor).toBe(0);
    const london = report.data.branches.find((b) => b.branchId === clinic.branch.id);
    expect(london).toMatchObject({ currency: 'GBP', bookings: 1, upcomingMinor: 9_900 });

    // One branch's report is in its own currency.
    const own = await call<Report>(`/v1/reports?from=${date}&to=${date}`, {
      token: clinic.token,
      branch: clinic.branch.id,
    });
    expect(own.data.currency).toBe('GBP');
    expect(own.data.totals.upcomingMinor).toBe(9_900);
  });

  it('keeps bookings inside opening hours and the room limit', async () => {
    const clinic = await twoBranches({
      rooms: 1,
      openingHours: allDay.map((h) => ({ ...h, startMin: 10 * 60, endMin: 12 * 60 })),
    });
    const date = nextWeek();
    const free = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}&branchId=${clinic.branch.id}`,
      { tenant: clinic.slug },
    );
    expect(free.data.slots[0]?.startsAt).toBe(karachi(date, '10:00'));
    expect(free.data.slots.at(-1)?.startsAt).toBe(karachi(date, '11:00'));

    // A second doctor at the same branch, but only one room: the 10:00 room is then taken.
    const second = await call<Staff>('/v1/staff', {
      token: clinic.token,
      body: { displayName: 'Dr. Hina', branchId: clinic.branch.id },
    });
    await call(`/v1/staff/${second.data.id}/hours`, {
      token: clinic.token,
      method: 'PUT',
      body: { hours: allDay },
    });
    await call(`/v1/services/${clinic.serviceId}`, {
      token: clinic.token,
      method: 'PUT',
      body: {
        name: 'HydraFacial',
        durationMin: 60,
        priceMinor: 1_500_000,
        staffIds: [clinic.staffId, clinic.doctorId, second.data.id],
      },
    });
    const first = await call<Appointment>('/v1/appointments', {
      token: clinic.token,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.doctorId,
        startsAt: karachi(date, '10:00'),
        client,
      },
    });
    expect(first.status).toBe(201);
    const clash = await call('/v1/appointments', {
      token: clinic.token,
      body: {
        serviceId: clinic.serviceId,
        staffId: second.data.id,
        startsAt: karachi(date, '10:00'),
        client: { ...client, phone: '+923001112222' },
      },
    });
    expect(clash.status).toBe(409);
  });

  it('limits a login to its branches', async () => {
    const clinic = await twoBranches();
    const date = nextWeek();
    for (const staffId of [clinic.staffId, clinic.doctorId]) {
      await call('/v1/appointments', {
        token: clinic.token,
        body: { serviceId: clinic.serviceId, staffId, startsAt: karachi(date, '10:00'), client },
      });
    }
    const created = await call<TeamLoginCreated>('/v1/team', {
      token: clinic.token,
      body: {
        name: 'Front desk',
        email: `desk-${Date.now()}@example.com`,
        role: 'receptionist',
        branchIds: [clinic.branch.id],
      },
    });
    expect(created.data.login.branchIds).toEqual([clinic.branch.id]);
    const login = await call<Session>('/v1/auth/login', {
      body: {
        email: created.data.login.email,
        password: created.data.temporaryPassword,
        tenantSlug: clinic.slug,
      },
    });
    const token = login.data.accessToken;
    expect(login.data.user.branchIds).toEqual([clinic.branch.id]);

    const range = `from=${karachi(date, '00:00')}&to=${karachi(date, '23:59')}`;
    const seen = await call<Appointment[]>(`/v1/appointments?${range}`, { token });
    expect(seen.data.map((a) => a.staff.id)).toEqual([clinic.doctorId]);

    const branches = await call<Branch[]>('/v1/branches', { token });
    expect(branches.data.map((b) => b.id)).toEqual([clinic.branch.id]);

    const main = branches.data.find((b) => b.isDefault);
    expect(main).toBeUndefined();
    const other = await call('/v1/appointments', {
      token,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: karachi(date, '12:00'),
        client,
      },
    });
    expect(other.status).toBe(403);
  });

  it('counts branches against the plan', async () => {
    const clinic = await setUpClinic();
    const plan = await call<MyPlan>('/v1/account/plan', { token: clinic.token });
    expect(plan.data.usage.branches).toBe(1);
    // The default plan on sign-up decides; without a branch limit a second branch opens.
    const second = await call<Branch>('/v1/branches', { token: clinic.token, body: branchBody() });
    if (plan.data.limits.maxBranches === 1) {
      expect(second.status).toBe(402);
    } else {
      expect(second.status).toBe(201);
    }
  });

  it('will not remove the main branch or one with history', async () => {
    const clinic = await twoBranches();
    const list = await call<Branch[]>('/v1/branches', { token: clinic.token });
    const main = list.data.find((b) => b.isDefault);
    expect(
      (await call(`/v1/branches/${main?.id}`, { token: clinic.token, method: 'DELETE' })).status,
    ).toBe(400);
    expect(
      (await call(`/v1/branches/${clinic.branch.id}`, { token: clinic.token, method: 'DELETE' }))
        .status,
    ).toBe(400);
    const empty = await call<Branch>('/v1/branches', {
      token: clinic.token,
      body: branchBody({ name: 'Gulberg' }),
    });
    expect(
      (await call(`/v1/branches/${empty.data.id}`, { token: clinic.token, method: 'DELETE' }))
        .status,
    ).toBe(204);
  });
});
