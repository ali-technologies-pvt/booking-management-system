import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type {
  BookingForms,
  ClientBooking,
  FormAnswers,
  FormSubmission,
  FormSubmissionSummary,
  FormTemplate,
  Hold,
} from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

const signature = `data:image/png;base64,${btoa('pretend-png-signature')}`;

type Clinic = Awaited<ReturnType<typeof setUpClinic>>;

const bookOnline = async (clinic: Clinic, startsAt: string) => {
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

const fromStarter = async (clinic: Clinic, starter: string) => {
  const made = await call<FormTemplate>('/v1/forms', { token: clinic.token, body: { starter } });
  expect(made.status).toBe(201);
  return made.data;
};

const formsOf = (clinic: Clinic, booking: ClientBooking) =>
  call<BookingForms>(`/v1/public/my-bookings/${booking.id}/forms?key=${booking.linkKey}`, {
    tenant: clinic.slug,
  });

/** Answers every question on a starter consent form. */
const consentAnswers = (form: { fields: FormTemplate['fields'] }): FormAnswers =>
  Object.fromEntries(
    form.fields
      .filter((f) => f.type !== 'heading' && f.type !== 'paragraph')
      .map((f) => [
        f.id,
        {
          value:
            f.type === 'checkbox'
              ? true
              : f.type === 'yes_no'
                ? f.detailsWhen === 'no'
                  ? 'yes'
                  : 'no'
                : 'None',
          details: null,
        },
      ]),
  );

describe('client forms', () => {
  it('lets the client fill in and sign the forms their visit needs', async () => {
    const clinic = await setUpClinic();
    const consent = await fromStarter(clinic, 'treatment-consent');
    await fromStarter(clinic, 'medical-history');
    await fromStarter(clinic, 'aftercare');

    const list = await call<FormTemplate[]>('/v1/forms', { token: clinic.token });
    expect(list.data.map((f) => f.kind).sort()).toEqual(['aftercare', 'consent', 'medical']);

    const booking = await bookOnline(clinic, karachi(nextWeek(), '11:00'));
    expect(booking.forms).toEqual({ required: 2, done: 0 });

    const opened = await formsOf(clinic, booking);
    expect(opened.status).toBe(200);
    expect(opened.data.forms.map((f) => [f.kind, f.status])).toEqual([
      ['medical', 'todo'],
      ['consent', 'todo'],
      ['aftercare', 'read'],
    ]);
    expect(opened.data.prefill.phone).toBe(client.phone);

    const path = `/v1/public/my-bookings/${booking.id}/forms/${consent.id}`;
    const incomplete = await call(path, {
      tenant: clinic.slug,
      body: {
        key: booking.linkKey,
        versionId: consent.versionId,
        answers: {},
        signerName: client.name,
        signature,
      },
    });
    expect(incomplete.status).toBe(400);

    const unsigned = await call(path, {
      tenant: clinic.slug,
      body: {
        key: booking.linkKey,
        versionId: consent.versionId,
        answers: consentAnswers(consent),
        signerName: client.name,
      },
    });
    expect(unsigned.status).toBe(400);

    const signed = await call<BookingForms>(path, {
      tenant: clinic.slug,
      body: {
        key: booking.linkKey,
        versionId: consent.versionId,
        answers: consentAnswers(consent),
        signerName: client.name,
        signature,
      },
    });
    expect(signed.status).toBe(201);
    expect(signed.data.forms.find((f) => f.templateId === consent.id)?.status).toBe('done');

    const again = await call<ClientBooking>(
      `/v1/public/my-bookings/${booking.id}?key=${booking.linkKey}`,
      { tenant: clinic.slug },
    );
    expect(again.data.forms).toEqual({ required: 2, done: 1 });

    // Answers and signature are encrypted, and signing is in the audit log.
    const row = await env.DB.prepare(
      'SELECT answers_encrypted, signature_encrypted, fingerprint FROM form_submissions',
    ).first<{ answers_encrypted: string; signature_encrypted: string; fingerprint: string }>();
    expect(row?.answers_encrypted).not.toContain('None');
    expect(row?.signature_encrypted).not.toContain('data:image');
    expect(row?.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    const audit = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'forms.signed'",
    ).first<{ n: number }>();
    expect(audit?.n).toBeGreaterThanOrEqual(1);

    // The clinic sees it in the patient record, with the exact wording that was signed.
    const forms = await call<FormSubmissionSummary[]>(
      `/v1/records/patients/${await clientIdOf(booking.id)}/forms`,
      { token: clinic.token },
    );
    expect(forms.status).toBe(200);
    expect(forms.data).toHaveLength(1);
    const detail = await call<FormSubmission>(`/v1/records/forms/${forms.data[0]?.id}`, {
      token: clinic.token,
    });
    expect(detail.data.signature).toBe(signature);
    expect(detail.data.content.title).toBe('Treatment consent');
    expect(detail.data.answers.agree?.value).toBe(true);
    expect(detail.data.visit?.serviceName).toBe('HydraFacial');
  });

  it('versions forms and asks for a new signature when the clinic says so', async () => {
    const clinic = await setUpClinic();
    const consent = await fromStarter(clinic, 'treatment-consent');
    const booking = await bookOnline(clinic, karachi(nextWeek(), '12:00'));
    const path = `/v1/public/my-bookings/${booking.id}/forms/${consent.id}`;
    const sign = (versionId: string) =>
      call(path, {
        tenant: clinic.slug,
        body: {
          key: booking.linkKey,
          versionId,
          answers: consentAnswers(consent),
          signerName: client.name,
          signature,
        },
      });
    expect((await sign(consent.versionId)).status).toBe(201);

    // Saving without changing the wording keeps the version.
    const { id, version, versionId, minVersion, starter, submissions, updatedAt, ...rest } =
      consent;
    void [version, versionId, minVersion, starter, submissions, updatedAt];
    const same = await call<FormTemplate>(`/v1/forms/${id}`, {
      token: clinic.token,
      method: 'PUT',
      body: rest,
    });
    expect(same.data.version).toBe(1);

    const changed = await call<FormTemplate>(`/v1/forms/${id}`, {
      token: clinic.token,
      method: 'PUT',
      body: { ...rest, intro: `${rest.intro}\n\nNew risk added.`, resignOlderVersions: true },
    });
    expect(changed.data.version).toBe(2);
    expect(changed.data.minVersion).toBe(2);

    const opened = await formsOf(clinic, booking);
    expect(opened.data.forms[0]?.status).toBe('todo');
    expect((await sign(consent.versionId)).status).toBe(409);
    expect((await sign(changed.data.versionId)).status).toBe(201);

    // A form that is filled in cannot be deleted, only switched off.
    const removed = await call<{ removed: boolean }>(`/v1/forms/${id}`, {
      token: clinic.token,
      method: 'DELETE',
    });
    expect(removed.data.removed).toBe(false);
    const after = await formsOf(clinic, booking);
    expect(after.data.forms).toHaveLength(0);
  });

  it('only asks for forms meant for the treatment and keeps answers from reception', async () => {
    const clinic = await setUpClinic();
    const other = await call<{ id: string }>('/v1/services', {
      token: clinic.token,
      body: { name: 'Botox', durationMin: 30, priceMinor: 2_000_000, staffIds: [clinic.staffId] },
    });
    const injectables = await fromStarter(clinic, 'injectables-consent');
    const { id, version, versionId, minVersion, starter, submissions, updatedAt, ...rest } =
      injectables;
    void [version, versionId, minVersion, starter, submissions, updatedAt];
    const scoped = await call<FormTemplate>(`/v1/forms/${id}`, {
      token: clinic.token,
      method: 'PUT',
      body: { ...rest, audience: { serviceIds: [other.data.id], branchIds: null } },
    });
    expect(scoped.status).toBe(200);
    const booking = await bookOnline(clinic, karachi(nextWeek(), '14:00'));
    expect(booking.forms.required).toBe(0);

    const email = `desk-${Date.now()}@example.com`;
    const created = await call<{ temporaryPassword: string }>('/v1/team', {
      token: clinic.token,
      body: { name: 'Front Desk', email, role: 'receptionist' },
    });
    const login = await call<{ accessToken: string }>('/v1/auth/login', {
      body: { email, password: created.data.temporaryPassword, tenantSlug: clinic.slug },
    });
    const desk = login.data.accessToken;
    expect((await call('/v1/forms', { token: desk })).status).toBe(403);
    const status = await call<Record<string, { required: number }>>(
      `/v1/forms/status?ids=${booking.id}`,
      { token: desk },
    );
    expect(status.data[booking.id]).toEqual({ required: 0, done: 0 });
    const link = await call<{ url: string }>(`/v1/forms/link/${booking.id}`, {
      token: desk,
      body: {},
    });
    expect(link.data.url).toContain(booking.linkKey);
    expect((await call(`/v1/records/forms/${booking.id}`, { token: desk })).status).toBe(403);
  });

  it('voids a signed form with a reason and keeps it on record', async () => {
    const clinic = await setUpClinic();
    const medical = await fromStarter(clinic, 'medical-history');
    const booking = await bookOnline(clinic, karachi(nextWeek(), '15:00'));
    const answers: FormAnswers = {
      name: { value: client.name, details: null },
      dob: { value: '1990-04-12', details: null },
      gender: { value: 'Female', details: null },
      phone: { value: client.phone, details: null },
      address: { value: '12 Mall Road, Lahore', details: null },
      conditions: { value: 'yes', details: 'Asthma' },
      medication: { value: 'no', details: null },
      allergies: { value: 'no', details: null },
      autoimmune: { value: 'no', details: null },
      bleeding: { value: 'no', details: null },
      pregnant: { value: 'no', details: null },
      smoke: { value: 'No', details: null },
      accurate: { value: true, details: null },
    };
    const signed = await call<BookingForms>(
      `/v1/public/my-bookings/${booking.id}/forms/${medical.id}`,
      {
        tenant: clinic.slug,
        body: {
          key: booking.linkKey,
          versionId: medical.versionId,
          answers,
          signerName: client.name,
          signature,
        },
      },
    );
    expect(signed.status).toBe(201);
    // A medical form lasts a year, so the next visit needs nothing new.
    const next = await bookOnline(clinic, karachi(nextWeek(), '16:00'));
    expect(next.forms).toEqual({ required: 1, done: 1 });

    const clientId = await clientIdOf(booking.id);
    const list = await call<FormSubmissionSummary[]>(`/v1/records/patients/${clientId}/forms`, {
      token: clinic.token,
    });
    const voided = await call<FormSubmission>(`/v1/records/forms/${list.data[0]?.id}/void`, {
      token: clinic.token,
      body: { reason: 'Wrong patient date of birth' },
    });
    expect(voided.data.voided?.reason).toBe('Wrong patient date of birth');
    const status = await call<Record<string, { done: number }>>(`/v1/forms/status?ids=${next.id}`, {
      token: clinic.token,
    });
    expect(status.data[next.id]?.done).toBe(0);
  });
});

const clientIdOf = async (appointmentId: string) =>
  (
    await env.DB.prepare('SELECT client_id FROM appointments WHERE id = ?')
      .bind(appointmentId)
      .first<{ client_id: string }>()
  )?.client_id ?? '';
