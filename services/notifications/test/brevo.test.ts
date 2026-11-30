import { describe, expect, it, vi } from 'vitest';
import { emailSettingsFromEnv, sendEmail, sendEmailBatch } from '@platform/email';

describe('Brevo', () => {
  const found = emailSettingsFromEnv({
    BREVO_API_KEY: 'xkeysib-test',
    RESEND_API_KEY: 're_test',
    EMAIL_FROM: 'Bookings <bookings@quickslogix.com>',
  });
  if (!found) throw new Error('expected email settings');
  const settings = found;

  it('is preferred over Resend and needs a sender', () => {
    expect(settings?.provider).toBe('brevo');
    expect(emailSettingsFromEnv({ RESEND_API_KEY: 're_x', EMAIL_FROM: 'a@b.co' })?.provider).toBe(
      'resend',
    );
    expect(emailSettingsFromEnv({ BREVO_API_KEY: 'x' })).toBeNull();
  });

  it("sends in the business's name with replies going to the business", async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response(JSON.stringify({ messageId: '<id@brevo>' }), { status: 201 })),
    );
    const result = await sendEmail(
      settings,
      {
        to: 'sara@example.com',
        subject: 'Booked',
        html: '<p>Hi</p>',
        text: 'Hi',
        fromName: 'Glow "Clinic"',
        replyTo: 'hello@glow.example',
        attachments: [
          { filename: 'visit.ics', content: 'BEGIN:VCALENDAR', contentType: 'text/calendar' },
        ],
      },
      fetcher as never,
    );
    expect(result).toEqual({ ok: true, providerRef: '<id@brevo>' });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test');
    expect(JSON.parse(init.body as string)).toMatchObject({
      sender: { email: 'bookings@quickslogix.com', name: 'Glow Clinic' },
      to: [{ email: 'sara@example.com' }],
      replyTo: { email: 'hello@glow.example' },
      attachment: [{ name: 'visit.ics', content: btoa('BEGIN:VCALENDAR') }],
    });
  });

  it('sends a batch one by one and reports each result', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"messageId":"a"}', { status: 201 }))
      .mockResolvedValueOnce(new Response('{"message":"bad"}', { status: 400 }));
    const msg = (to: string) => ({ to, subject: 'Offer', html: '<p>x</p>', text: 'x' });
    const results = await sendEmailBatch(
      settings,
      [msg('a@example.com'), msg('b@example.com')],
      fetcher,
    );
    expect(results[0]).toEqual({ ok: true, providerRef: 'a' });
    expect(results[1]).toMatchObject({ ok: false, retryable: false });
  });
});
