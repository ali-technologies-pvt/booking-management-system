import { env } from 'cloudflare:workers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ClientBooking,
  CustomerAccountsOverview,
  CustomerSession,
  Hold,
  NotificationJob,
  Staff,
} from '@platform/contracts';
import { call, karachi, nextWeek, setUpClinic } from './helpers';

const person = {
  name: 'Zara Ahmed',
  email: 'zara@example.com',
  phone: '+923001112233',
  password: 'glow-skin-2026',
};

/** Captures the account emails the API queues, so the test can open their links. */
const captureEmails = () => {
  const sent: NotificationJob[] = [];
  vi.spyOn(env.NOTIFICATIONS, 'send').mockImplementation(((job: NotificationJob) => {
    sent.push(job);
    return Promise.resolve();
  }) as never);
  const tokenFrom = (purpose: 'verify' | 'reset') => {
    const job = sent.filter((j) => j.type === 'account.email' && j.purpose === purpose).at(-1);
    if (!job || job.type !== 'account.email') throw new Error(`no ${purpose} email`);
    return new URL(job.link).searchParams.get('token') ?? '';
  };
  return { sent, tokenFrom };
};

afterEach(() => vi.restoreAllMocks());

describe('customer accounts', () => {
  it('signs up, verifies the email, signs in and sees their bookings', async () => {
    const mail = captureEmails();
    const clinic = await setUpClinic();
    const signup = await call<CustomerSession>('/v1/public/account/signup', {
      tenant: clinic.slug,
      body: person,
    });
    expect(signup.status).toBe(201);
    expect(signup.data.customer.emailVerified).toBe(false);

    const again = await call('/v1/public/account/signup', { tenant: clinic.slug, body: person });
    expect(again.status).toBe(409);

    const verified = await call<{ emailVerified: boolean }>('/v1/public/account/verify', {
      tenant: clinic.slug,
      body: { token: mail.tokenFrom('verify') },
    });
    expect(verified.data.emailVerified).toBe(true);

    const login = await call<CustomerSession>('/v1/public/account/login', {
      tenant: clinic.slug,
      body: { email: person.email, password: person.password },
    });
    expect(login.status).toBe(200);
    const token = login.data.accessToken;

    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: {
        serviceId: clinic.serviceId,
        staffId: clinic.staffId,
        startsAt: karachi(nextWeek(), '10:00'),
      },
    });
    await call('/v1/public/bookings', {
      tenant: clinic.slug,
      body: {
        holdId: hold.data.holdId,
        staffId: clinic.staffId,
        client: { name: person.name, email: person.email, phone: person.phone },
      },
    });
    const bookings = await call<ClientBooking[]>('/v1/public/account/bookings', {
      tenant: clinic.slug,
      token,
    });
    expect(bookings.data).toHaveLength(1);
    expect(bookings.data[0]?.linkKey).toBeTruthy();

    // The token only works on this business's booking site, and never as a staff token.
    const other = await setUpClinic();
    expect((await call('/v1/public/account/me', { tenant: other.slug, token })).status).toBe(401);
    expect((await call('/v1/services', { token })).status).toBe(401);

    const overview = await call<CustomerAccountsOverview>('/v1/customer-accounts', {
      token: clinic.token,
    });
    expect(overview.data).toMatchObject({ total: 1, verified: 1, active: 1, newThisMonth: 1 });
    expect(overview.data.accounts[0]?.bookings).toBe(1);
  });

  it('resets a forgotten password with a one-time link', async () => {
    const mail = captureEmails();
    const clinic = await setUpClinic();
    await call('/v1/public/account/signup', { tenant: clinic.slug, body: person });

    const unknown = await call('/v1/public/account/forgot', {
      tenant: clinic.slug,
      body: { email: 'nobody@example.com' },
    });
    expect(unknown.status).toBe(200);
    await call('/v1/public/account/forgot', { tenant: clinic.slug, body: { email: person.email } });
    const resetToken = mail.tokenFrom('reset');

    const reset = await call<CustomerSession>('/v1/public/account/reset', {
      tenant: clinic.slug,
      body: { token: resetToken, password: 'a-brand-new-password' },
    });
    expect(reset.status).toBe(200);
    expect(reset.data.customer.emailVerified).toBe(true);

    const reused = await call('/v1/public/account/reset', {
      tenant: clinic.slug,
      body: { token: resetToken, password: 'another-password-1' },
    });
    expect(reused.status).toBe(400);

    const oldPassword = await call('/v1/public/account/login', {
      tenant: clinic.slug,
      body: { email: person.email, password: person.password },
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await call('/v1/public/account/login', {
      tenant: clinic.slug,
      body: { email: person.email, password: 'a-brand-new-password' },
    });
    expect(newPassword.status).toBe(200);
  });
});

describe('team defaults', () => {
  it('gives a new team member Mon to Sat, 9 to 6, so they can be booked straight away', async () => {
    const clinic = await setUpClinic();
    const created = await call<Staff>('/v1/staff', {
      token: clinic.token,
      body: { displayName: 'Hira Ahmed' },
    });
    const team = await call<Staff[]>('/v1/staff', { token: clinic.token });
    const hira = team.data.find((s) => s.id === created.data.id);
    expect(hira?.workingHours).toHaveLength(6);
    expect(hira?.workingHours[0]).toEqual({ weekday: 1, startMin: 540, endMin: 1080 });
  });
});
