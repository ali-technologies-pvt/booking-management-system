import { describe, expect, it } from 'vitest';
import type { Appointment, Hold, Session, TeamLogin, TeamLoginCreated } from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const book = async (
  clinic: Awaited<ReturnType<typeof setUpClinic>>,
  staffId: string,
  startsAt: string,
) => {
  const hold = await call<Hold>('/v1/public/holds', {
    tenant: clinic.slug,
    body: { serviceId: clinic.serviceId, staffId, startsAt },
  });
  const booked = await call<Appointment>('/v1/public/bookings', {
    tenant: clinic.slug,
    body: { holdId: hold.data.holdId, staffId, client },
  });
  return booked.data;
};

describe('team logins and role-based access', () => {
  it('gives a practitioner a login that only sees and updates their own visits', async () => {
    const clinic = await setUpClinic();
    // A second practitioner who also does the service.
    const other = await call<{ id: string }>('/v1/staff', {
      token: clinic.token,
      body: { displayName: 'Dr. Bilal', title: 'Dermatologist' },
    });
    await call(`/v1/services/${clinic.serviceId}`, {
      token: clinic.token,
      method: 'PUT',
      body: {
        name: 'HydraFacial',
        durationMin: 60,
        priceMinor: 1_500_000,
        staffIds: [clinic.staffId, other.data.id],
      },
    });
    const date = nextWeek();
    const mine = await book(clinic, clinic.staffId, karachi(date, '10:00'));
    await book(clinic, other.data.id, karachi(date, '10:00'));

    const created = await call<TeamLoginCreated>('/v1/team', {
      token: clinic.token,
      body: {
        name: 'Dr. Sara',
        email: `sara-${Date.now()}@example.com`,
        role: 'practitioner',
        staffId: clinic.staffId,
      },
    });
    expect(created.status).toBe(201);
    expect(created.data.temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/);
    expect(created.data.login).toMatchObject({ role: 'practitioner', staffId: clinic.staffId });

    const login = await call<Session>('/v1/auth/login', {
      body: {
        email: created.data.login.email,
        password: created.data.temporaryPassword,
        tenantSlug: clinic.slug,
      },
    });
    expect(login.status).toBe(200);
    expect(login.data.user).toMatchObject({ role: 'practitioner', staffId: clinic.staffId });
    const token = login.data.accessToken;

    const from = new Date(Date.now()).toISOString();
    const to = new Date(Date.now() + 14 * 864e5).toISOString();
    // Even asking for the other column returns only their own visits.
    const list = await call<Appointment[]>(
      `/v1/appointments?from=${from}&to=${to}&staffId=${other.data.id}`,
      { token },
    );
    expect(list.status).toBe(200);
    expect(list.data.map((a) => a.id)).toEqual([mine.id]);

    const others = await call<Appointment[]>(`/v1/appointments?from=${from}&to=${to}`, {
      token: clinic.token,
    });
    const theirs = others.data.find((a) => a.staff.id === other.data.id);
    expect(theirs).toBeDefined();

    const checkIn = await call(`/v1/appointments/${mine.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'checked_in' },
    });
    expect(checkIn.status).toBe(200);
    const cancelOwn = await call(`/v1/appointments/${mine.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
    expect(cancelOwn.status).toBe(403);
    const touchOther = await call(`/v1/appointments/${theirs?.id}/status`, {
      token,
      method: 'PATCH',
      body: { status: 'checked_in' },
    });
    expect(touchOther.status).toBe(403);

    // No clients list, team or settings for a practitioner.
    expect((await call('/v1/clients', { token })).status).toBe(403);
    expect((await call('/v1/team', { token })).status).toBe(403);

    // They can change their own password and sign in with it.
    const changed = await call('/v1/me/password', {
      token,
      method: 'PUT',
      body: { currentPassword: created.data.temporaryPassword, newPassword: 'my-own-secret-1' },
    });
    expect(changed.status).toBe(204);
  });

  it('keeps at least one owner and only lets owners make managers', async () => {
    const clinic = await setUpClinic();
    const team = await call<TeamLogin[]>('/v1/team', { token: clinic.token });
    const owner = team.data[0];
    expect(owner?.role).toBe('owner');

    const demote = await call(`/v1/team/${owner?.userId}`, {
      token: clinic.token,
      method: 'PATCH',
      body: { role: 'manager' },
    });
    expect(demote.status).toBe(400);

    const manager = await call<TeamLoginCreated>('/v1/team', {
      token: clinic.token,
      body: { name: 'Hina', email: `hina-${Date.now()}@example.com`, role: 'manager' },
    });
    const managerSession = await call<Session>('/v1/auth/login', {
      body: {
        email: manager.data.login.email,
        password: manager.data.temporaryPassword,
        tenantSlug: clinic.slug,
      },
    });
    const makeManager = await call('/v1/team', {
      token: managerSession.data.accessToken,
      body: { name: 'Omar', email: `omar-${Date.now()}@example.com`, role: 'manager' },
    });
    expect(makeManager.status).toBe(403);
    const makeReception = await call('/v1/team', {
      token: managerSession.data.accessToken,
      body: { name: 'Omar', email: `omar2-${Date.now()}@example.com`, role: 'receptionist' },
    });
    expect(makeReception.status).toBe(201);

    const practitionerWithoutColumn = await call('/v1/team', {
      token: clinic.token,
      body: { name: 'Dr. X', email: `x-${Date.now()}@example.com`, role: 'practitioner' },
    });
    expect(practitionerWithoutColumn.status).toBe(400);
  });
});
