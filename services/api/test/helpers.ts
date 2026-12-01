import { exports } from 'cloudflare:workers';
import type { Session } from '@platform/contracts';
import { addDays, localDateAt } from '@platform/scheduling';

export const TZ = 'Asia/Karachi';

interface CallOptions {
  method?: string;
  body?: unknown;
  token?: string;
  tenant?: string;
  /** The branch picked in the Business Portal's switcher. */
  branch?: string;
}

/** Calls the API worker the same way a browser would and returns status + parsed JSON. */
export const call = async <T = unknown>(path: string, options: CallOptions = {}) => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.tenant) headers['X-Tenant'] = options.tenant;
  if (options.branch) headers['X-Branch'] = options.branch;
  const response = await exports.default.fetch(`https://api.localhost${path}`, {
    method: options.method ?? (options.body ? 'POST' : 'GET'),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const json = text
    ? (JSON.parse(text) as { data: T; error?: { code: string; message: string } })
    : null;
  return { status: response.status, data: json?.data as T, error: json?.error };
};

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

/** Signs up a fresh business and returns its owner session. */
export const signUp = async (overrides: Record<string, unknown> = {}) => {
  const slug = `clinic-${unique()}`;
  const result = await call<Session>('/v1/signup', {
    body: {
      businessName: 'Glow Aesthetics',
      slug,
      country: 'PK',
      timezone: TZ,
      ownerName: 'Ayesha Khan',
      email: `${slug}@example.com`,
      password: 'correct horse battery',
      ...overrides,
    },
  });
  if (result.status !== 201) throw new Error(`signup failed: ${JSON.stringify(result.error)}`);
  return { session: result.data, token: result.data.accessToken, slug };
};

/** A business with one practitioner who works 9:00-17:00 every day and one 60-minute service. */
export const setUpClinic = async () => {
  const { token, slug, session } = await signUp();

  const staff = await call<{ id: string }>('/v1/staff', {
    token,
    body: { displayName: 'Dr. Sara', title: 'Dermatologist' },
  });
  const hours = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    startMin: 9 * 60,
    endMin: 17 * 60,
  }));
  await call(`/v1/staff/${staff.data.id}/hours`, { token, method: 'PUT', body: { hours } });

  const service = await call<{ id: string }>('/v1/services', {
    token,
    body: {
      name: 'HydraFacial',
      durationMin: 60,
      priceMinor: 1_500_000,
      staffIds: [staff.data.id],
    },
  });

  return { token, slug, session, staffId: staff.data.id, serviceId: service.data.id };
};

/** A date a week from now in the clinic's timezone, always inside the booking window. */
export const nextWeek = () => addDays(localDateAt(Date.now(), TZ), 7);

/** UTC ISO string for a wall-clock time on a Karachi date (UTC+5, no DST). */
export const karachi = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y ?? 0, (mo ?? 1) - 1, d ?? 1, (h ?? 0) - 5, m ?? 0)).toISOString();
};

export const client = {
  name: 'Fatima Ali',
  email: 'fatima@example.com',
  phone: '+923001234567',
};
