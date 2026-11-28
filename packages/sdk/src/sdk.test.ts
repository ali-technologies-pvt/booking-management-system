import { describe, expect, it } from 'vitest';
import { ApiRequestError, HttpClient } from './client';
import { formatMoney, parseMoney } from './money';
import { toE164 } from './phone';
import { addDaysTo, clockToMinutes, minutesToClock, todayIn } from './time';

const respond = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('HttpClient', () => {
  it('unwraps the data envelope', async () => {
    const http = new HttpClient({
      baseUrl: 'https://api.test',
      fetcher: respond(200, { data: { ok: 1 } }),
    });
    expect(await http.get('/x')).toEqual({ ok: 1 });
  });

  it('turns API errors into ApiRequestError with field messages', async () => {
    const body = {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Fix it',
        details: { fields: [{ path: 'client.phone', message: 'Bad phone' }] },
      },
    };
    const http = new HttpClient({ baseUrl: 'https://api.test', fetcher: respond(400, body) });
    const error = await http.post('/x', {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).code).toBe('VALIDATION_FAILED');
    expect((error as ApiRequestError).fieldError('client.phone')).toBe('Bad phone');
  });

  it('reports network failures in plain words', async () => {
    const fetcher = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    const http = new HttpClient({ baseUrl: 'https://api.test', fetcher });
    await expect(http.get('/x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });

  it('calls onUnauthenticated on 401', async () => {
    let signedOut = false;
    const http = new HttpClient({
      baseUrl: 'https://api.test',
      fetcher: respond(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in' } }),
      onUnauthenticated: () => {
        signedOut = true;
      },
    });
    await http.get('/x').catch(() => undefined);
    expect(signedOut).toBe(true);
  });
});

describe('money', () => {
  it('formats each currency the local way', () => {
    expect(formatMoney(4550, 'GBP')).toBe('£45.50');
    expect(formatMoney(12000, 'USD')).toBe('$120.00');
    expect(formatMoney(1_500_000, 'PKR')).toMatch(/15,000/);
  });

  it('parses typed prices', () => {
    expect(parseMoney('45.5')).toBe(4550);
    expect(parseMoney('£1,200')).toBe(120000);
    expect(parseMoney('abc')).toBeNull();
  });
});

describe('time helpers', () => {
  it('converts clocks and dates', () => {
    expect(minutesToClock(570)).toBe('09:30');
    expect(clockToMinutes('17:45')).toBe(1065);
    expect(addDaysTo('2026-12-31', 1)).toBe('2027-01-01');
    expect(todayIn('Asia/Karachi', new Date(Date.UTC(2026, 10, 28, 20)))).toBe('2026-11-29');
  });
});

describe('toE164', () => {
  it('adds the country code to local numbers and drops the leading zero', () => {
    expect(toE164('0300 1234567', 'PK')).toBe('+923001234567');
    expect(toE164('07700 900123', 'GB')).toBe('+447700900123');
    expect(toE164('(415) 555-0100', 'US')).toBe('+14155550100');
  });

  it('keeps numbers that already have a country code', () => {
    expect(toE164('+92 300 1234567', 'GB')).toBe('+923001234567');
  });
});
