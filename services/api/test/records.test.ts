import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type {
  PatientRecord,
  Prescription,
  PrescriptionDesign,
  RecordPhoto,
} from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A clinic with one booked patient, returned with the patient's client id. */
const clinicWithPatient = async () => {
  const clinic = await setUpClinic();
  const booked = await call<{ client: { id: string } }>('/v1/appointments', {
    token: clinic.token,
    body: {
      serviceId: clinic.serviceId,
      staffId: clinic.staffId,
      startsAt: karachi(nextWeek(), '10:00'),
      client,
    },
  });
  expect(booked.status).toBe(201);
  return { ...clinic, clientId: booked.data.client.id };
};

const upload = (path: string, token: string, fields: Record<string, string | File>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return exports.default.fetch(`https://api.localhost${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
};

describe('patient records', () => {
  it('finds a patient by phone and keeps notes and prescriptions in their history', async () => {
    const clinic = await clinicWithPatient();
    const found = await call<{ id: string }[]>('/v1/records/patients?search=3001234', {
      token: clinic.token,
    });
    expect(found.data.map((p) => p.id)).toContain(clinic.clientId);

    const note = await call(`/v1/records/patients/${clinic.clientId}/notes`, {
      token: clinic.token,
      body: { body: 'Mild redness after peel. Review in 2 weeks.' },
    });
    expect(note.status).toBe(201);

    const rx = await call<Prescription>(`/v1/records/patients/${clinic.clientId}/prescriptions`, {
      token: clinic.token,
      body: {
        items: [
          {
            medicine: 'Hydrocortisone 1% cream',
            dose: 'Thin layer',
            frequency: 'Twice a day',
            duration: '5 days',
          },
        ],
        advice: 'Avoid sun exposure.',
        followUpOn: nextWeek(),
      },
    });
    expect(rx.status).toBe(201);
    expect(rx.data.items[0]?.medicine).toBe('Hydrocortisone 1% cream');

    const record = await call<PatientRecord>(`/v1/records/patients/${clinic.clientId}`, {
      token: clinic.token,
    });
    expect(record.data.patient.phone).toBe(client.phone);
    expect(record.data.appointments).toHaveLength(1);
    expect(record.data.notes[0]?.body).toContain('Mild redness');
    expect(record.data.prescriptions[0]?.advice).toBe('Avoid sun exposure.');

    // Stored encrypted, and every read is audited.
    const stored = await env.DB.prepare('SELECT body_encrypted FROM clinical_notes').all<{
      body_encrypted: string;
    }>();
    expect(stored.results.some((r) => r.body_encrypted.includes('redness'))).toBe(false);
    const audits = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'records.viewed' AND entity_id = ?",
    )
      .bind(clinic.clientId)
      .first<{ n: number }>();
    expect(audits?.n).toBe(1);
  });

  it('keeps patient photos private and needs consent', async () => {
    const clinic = await clinicWithPatient();
    const path = `/v1/records/patients/${clinic.clientId}/photos`;
    const file = new File([png], 'cheek.png', { type: 'image/png' });
    const refused = await upload(path, clinic.token, { file });
    expect(refused.status).toBe(400);

    const added = await upload(path, clinic.token, { file, consent: 'yes', caption: 'Before' });
    expect(added.status).toBe(201);
    const photo = ((await added.json()) as { data: RecordPhoto }).data;

    const served = await exports.default.fetch(
      `https://api.localhost/v1/records/photos/${photo.id}`,
      { headers: { Authorization: `Bearer ${clinic.token}` } },
    );
    expect(served.status).toBe(200);
    expect(served.headers.get('cache-control')).toContain('no-store');

    const anonymous = await exports.default.fetch(
      `https://api.localhost/v1/records/photos/${photo.id}`,
    );
    expect(anonymous.status).toBe(401);
    const row = await env.DB.prepare('SELECT storage_key FROM record_photos WHERE id = ?')
      .bind(photo.id)
      .first<{ storage_key: string }>();
    const publicMedia = await exports.default.fetch(
      `https://api.localhost/v1/media/${row?.storage_key ?? ''}`,
    );
    expect(publicMedia.status).toBe(404);
  });

  it('does not let reception read records', async () => {
    const clinic = await clinicWithPatient();
    const email = `desk-${Date.now()}@example.com`;
    const created = await call<{ temporaryPassword: string }>('/v1/team', {
      token: clinic.token,
      body: { name: 'Front Desk', email, role: 'receptionist' },
    });
    const login = await call<{ accessToken: string }>('/v1/auth/login', {
      body: { email, password: created.data.temporaryPassword, tenantSlug: clinic.slug },
    });
    const record = await call(`/v1/records/patients/${clinic.clientId}`, {
      token: login.data.accessToken,
    });
    expect(record.status).toBe(403);
  });

  it('saves the prescription design and the clinic letterhead', async () => {
    const clinic = await setUpClinic();
    const saved = await call<PrescriptionDesign>('/v1/records/design', {
      token: clinic.token,
      method: 'PUT',
      body: {
        marginTopMm: 60,
        marginBottomMm: 30,
        marginSideMm: 20,
        doctorLine: 'PMDC 12345-P',
        footer: null,
      },
    });
    expect(saved.data).toMatchObject({ marginTopMm: 60, doctorLine: 'PMDC 12345-P' });
    const pdf = new File(['%PDF-1.4\n%%EOF'], 'letterhead.pdf', { type: 'application/pdf' });
    const uploaded = await upload('/v1/records/design/letterhead', clinic.token, { file: pdf });
    expect(uploaded.status).toBe(200);
    const design = ((await uploaded.json()) as { data: PrescriptionDesign }).data;
    expect(design.letterhead).toMatchObject({ type: 'application/pdf', name: 'letterhead.pdf' });
    expect(design.marginTopMm).toBe(60);
    const file = await exports.default.fetch('https://api.localhost/v1/records/design/letterhead', {
      headers: { Authorization: `Bearer ${clinic.token}` },
    });
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('application/pdf');
  });
});
