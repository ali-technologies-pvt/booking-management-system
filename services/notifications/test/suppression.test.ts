import { describe, expect, it, vi } from 'vitest';
import { sendEmail, sendEmailBatch, type EmailSettings } from '@platform/email';

const message = (to: string) => ({ to, subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' });

describe('bounce protection', () => {
  const settings: EmailSettings = {
    apiKey: 're_test',
    from: 'Bookings <bookings@quickslogix.com>',
    suppressed: (addresses) =>
      Promise.resolve(
        new Set(addresses.map((a) => a.toLowerCase()).filter((a) => a === 'gone@example.com')),
      ),
  };

  it('never sends to a blocked address', async () => {
    const fetcher = vi.fn();
    const result = await sendEmail(settings, message('Gone@example.com'), fetcher as never);
    expect(result).toMatchObject({ ok: false, retryable: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('leaves blocked addresses out of a batch and keeps the order of results', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ data: [{ id: 'a' }, { id: 'b' }] }))),
    );
    const results = await sendEmailBatch(
      settings,
      [message('one@example.com'), message('gone@example.com'), message('two@example.com')],
      fetcher as never,
    );
    const sent = JSON.parse(
      (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body as string,
    );
    expect(sent.map((m: { to: string[] }) => m.to[0])).toEqual([
      'one@example.com',
      'two@example.com',
    ]);
    expect(results.map((r) => r.ok)).toEqual([true, false, true]);
    expect(results[2]).toEqual({ ok: true, providerRef: 'b' });
  });
});
