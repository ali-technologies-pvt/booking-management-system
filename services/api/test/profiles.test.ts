import { exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { PublicProfile } from '@platform/contracts';
import { call, setUpClinic } from './helpers';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const send = async (path: string, token: string, method = 'POST') => {
  const form = new FormData();
  form.append('file', new File([png], 'face.png', { type: 'image/png' }));
  const response = await exports.default.fetch(`https://api.localhost${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    body: method === 'POST' ? form : undefined,
  });
  return {
    status: response.status,
    json: (await response.json()) as { data: { photo: string | null } },
  };
};

describe('profiles and photos', () => {
  it('shows a team member photo on the public profile and removes it again', async () => {
    const clinic = await setUpClinic();
    const added = await send(`/v1/staff/${clinic.staffId}/photo`, clinic.token);
    expect(added.status).toBe(200);
    expect(added.json.data.photo).toMatch(/^\/v1\/media\/.+\/people\/.+\.png$/);

    const profile = await call<PublicProfile>('/v1/public/profile', { tenant: clinic.slug });
    expect(profile.data.team[0]?.photo).toBe(added.json.data.photo);
    const served = await exports.default.fetch(`https://api.localhost${added.json.data.photo}`);
    expect(served.status).toBe(200);

    const removed = await send(`/v1/staff/${clinic.staffId}/photo`, clinic.token, 'DELETE');
    expect(removed.json.data.photo).toBeNull();
    const after = await call<PublicProfile>('/v1/public/profile', { tenant: clinic.slug });
    expect(after.data.team[0]?.photo).toBeNull();
  });

  it('lets a team member update their own name, phone and photo', async () => {
    const clinic = await setUpClinic();
    const updated = await call<{ name: string; phone: string | null }>('/v1/me/profile', {
      token: clinic.token,
      method: 'PUT',
      body: { name: 'Ali Raza', phone: '+923001234567' },
    });
    expect(updated.status).toBe(200);
    expect(updated.data).toMatchObject({ name: 'Ali Raza', phone: '+923001234567' });
    const photo = await send('/v1/me/photo', clinic.token);
    expect(photo.status).toBe(200);
    expect(photo.json.data.photo).toMatch(/\/people\//);
  });

  it('refuses a file that is not a photo', async () => {
    const clinic = await setUpClinic();
    const form = new FormData();
    form.append('file', new File(['hi'], 'a.txt', { type: 'text/plain' }));
    const response = await exports.default.fetch('https://api.localhost/v1/me/photo', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clinic.token}` },
      body: form,
    });
    expect(response.status).toBe(400);
  });
});
