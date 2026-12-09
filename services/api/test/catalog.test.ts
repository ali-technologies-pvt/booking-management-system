import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type {
  Appointment,
  Availability,
  Hold,
  Media,
  PublicProfile,
  Service,
} from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const packages = [
  {
    name: 'One area',
    description: 'Forehead or frown lines',
    priceMinor: 2_000_000,
    durationMin: 30,
  },
  { name: 'Three areas', description: null, priceMinor: 4_500_000, durationMin: 60 },
];

const withPackages = async () => {
  const clinic = await setUpClinic();
  const saved = await call<Service>(`/v1/services/${clinic.serviceId}`, {
    token: clinic.token,
    method: 'PUT',
    body: {
      name: 'Anti-wrinkle',
      durationMin: 60,
      priceMinor: 2_000_000,
      staffIds: [clinic.staffId],
      packages,
    },
  });
  expect(saved.status).toBe(200);
  return { ...clinic, service: saved.data };
};

const upload = async (token: string, form: FormData) => {
  const response = await exports.default.fetch('https://api.localhost/v1/settings/media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: response.status, json: (await response.json()) as { data: Media[] } };
};

describe('services with packages', () => {
  it('saves, updates and removes packages', async () => {
    const clinic = await withPackages();
    expect(clinic.service.packages.map((p) => p.name)).toEqual(['One area', 'Three areas']);
    const [first] = clinic.service.packages;
    const updated = await call<Service>(`/v1/services/${clinic.serviceId}`, {
      token: clinic.token,
      method: 'PUT',
      body: {
        name: 'Anti-wrinkle',
        durationMin: 60,
        priceMinor: 2_000_000,
        staffIds: [clinic.staffId],
        packages: [{ ...first, priceMinor: 2_200_000 }],
      },
    });
    expect(updated.data.packages).toHaveLength(1);
    expect(updated.data.packages[0]?.id).toBe(first?.id);
    expect(updated.data.packages[0]?.priceMinor).toBe(2_200_000);
  });

  it('uses the package length for slots and its price for the booking', async () => {
    const clinic = await withPackages();
    const short = clinic.service.packages.find((p) => p.durationMin === 30);
    const date = nextWeek();

    const noPackage = await call(
      `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
      { tenant: clinic.slug },
    );
    expect(noPackage.status).toBe(400);

    const slots = await call<Availability>(
      `/v1/public/availability?serviceId=${clinic.serviceId}&packageId=${short?.id}&date=${date}`,
      { tenant: clinic.slug },
    );
    // 9:00 to 16:30 every 15 minutes = 31 starts for a 30-minute package.
    expect(slots.data.slots).toHaveLength(31);

    const startsAt = karachi(date, '10:00');
    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: {
        serviceId: clinic.serviceId,
        packageId: short?.id,
        staffId: clinic.staffId,
        startsAt,
      },
    });
    expect(hold.status).toBe(201);
    expect(Date.parse(hold.data.endsAt) - Date.parse(startsAt)).toBe(30 * 60_000);

    // The longer package cannot be booked into the shorter hold.
    const long = clinic.service.packages.find((p) => p.durationMin === 60);
    const wrong = await call('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: hold.data.holdId, staffId: clinic.staffId, packageId: long?.id, client },
    });
    expect(wrong.status).toBeGreaterThanOrEqual(400);

    const booking = await call<Appointment>('/v1/public/bookings', {
      tenant: clinic.slug,
      body: { holdId: hold.data.holdId, staffId: clinic.staffId, packageId: short?.id, client },
    });
    expect(booking.status).toBe(201);
    expect(booking.data.priceMinor).toBe(2_000_000);
    expect(booking.data.service.packageName).toBe('One area');
  });

  it('books a package from reception', async () => {
    const clinic = await withPackages();
    const long = clinic.service.packages.find((p) => p.durationMin === 60);
    const result = await call<Appointment>('/v1/appointments', {
      token: clinic.token,
      body: {
        serviceId: clinic.serviceId,
        packageId: long?.id,
        staffId: clinic.staffId,
        startsAt: karachi(nextWeek(), '13:00'),
        client,
      },
    });
    expect(result.status).toBe(201);
    expect(result.data.priceMinor).toBe(4_500_000);
    expect(result.data.service.packageName).toBe('Three areas');
  });
});

describe('photos and profile', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('uploads, serves, orders and deletes service photos', async () => {
    const clinic = await setUpClinic();
    const form = () => {
      const f = new FormData();
      f.append('file', new File([png], 'a.png', { type: 'image/png' }));
      f.append('serviceId', clinic.serviceId);
      return f;
    };
    await upload(clinic.token, form());
    const second = await upload(clinic.token, form());
    expect(second.status).toBe(201);
    expect(second.json.data).toHaveLength(2);

    const [a, b] = second.json.data;
    const served = await exports.default.fetch(`https://api.localhost${a?.path}`);
    expect(served.status).toBe(200);
    expect(served.headers.get('Content-Type')).toBe('image/png');
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(png);

    const ordered = await call<Media[]>('/v1/settings/media/order', {
      token: clinic.token,
      method: 'PUT',
      body: { serviceId: clinic.serviceId, ids: [b?.id, a?.id] },
    });
    expect(ordered.data.map((m) => m.id)).toEqual([b?.id, a?.id]);

    const services = await call<Service[]>('/v1/public/services', { tenant: clinic.slug });
    expect(services.data[0]?.images.map((m) => m.id)).toEqual([b?.id, a?.id]);

    const removed = await call(`/v1/settings/media/${a?.id}`, {
      token: clinic.token,
      method: 'DELETE',
    });
    expect(removed.status).toBe(204);
    expect((await exports.default.fetch(`https://api.localhost${a?.path}`)).status).toBe(404);
  });

  it('refuses files that are not photos', async () => {
    const clinic = await setUpClinic();
    const f = new FormData();
    f.append('file', new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' }));
    expect((await upload(clinic.token, f)).status).toBe(400);
  });

  it('publishes the business profile with gallery, team and hours', async () => {
    const clinic = await setUpClinic();
    const saved = await call('/v1/settings/profile', {
      token: clinic.token,
      method: 'PUT',
      body: { headline: 'Doctor-led skin clinic', about: 'We care.', highlights: ['Doctor-led'] },
    });
    expect(saved.status).toBe(200);
    const f = new FormData();
    f.append('file', new File([png], 'cover.png', { type: 'image/png' }));
    await upload(clinic.token, f);

    const profile = await call<PublicProfile>('/v1/public/profile', { tenant: clinic.slug });
    expect(profile.data.profile.headline).toBe('Doctor-led skin clinic');
    expect(profile.data.gallery).toHaveLength(1);
    expect(profile.data.team[0]?.displayName).toBe('Dr. Sara');
    expect(profile.data.hours).toHaveLength(7);
    expect(profile.data.hours[0]).toEqual({ weekday: 0, startMin: 540, endMin: 1020 });
    expect(profile.data.stats).toEqual({ visits: 0, clients: 0 });
  });
});
