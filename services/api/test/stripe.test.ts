import { describe, expect, it } from 'vitest';
import {
  createCheckoutSession,
  signStripePayload,
  verifyStripeSignature,
} from '../src/modules/payments/stripe';

const config = { secretKey: 'sk_test_abcdefghij1234', webhookSecret: 'whsec_abcdefghij1234' };

describe('Stripe client', () => {
  it('accepts a correctly signed webhook and rejects anything else', async () => {
    const body = JSON.stringify({ type: 'checkout.session.completed' });
    const header = await signStripePayload(body, config.webhookSecret);
    expect(await verifyStripeSignature(body, header, config.webhookSecret)).toBe(true);

    expect(await verifyStripeSignature(body + ' ', header, config.webhookSecret)).toBe(false);
    expect(await verifyStripeSignature(body, header, 'whsec_someotherkey123')).toBe(false);
    expect(await verifyStripeSignature(body, null, config.webhookSecret)).toBe(false);
    expect(await verifyStripeSignature(body, 't=1,v1=zz', config.webhookSecret)).toBe(false);
  });

  it('refuses a replayed webhook with an old timestamp', async () => {
    const body = '{}';
    const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
    const header = await signStripePayload(body, config.webhookSecret, tenMinutesAgo);
    expect(await verifyStripeSignature(body, header, config.webhookSecret)).toBe(false);
  });

  it('asks Stripe for a hosted Checkout page with the amount, return links and booking id', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const session = await createCheckoutSession(
      config,
      {
        appointmentId: '01APPT',
        tenantId: '01TENANT',
        productName: 'HydraFacial',
        amountMinor: 5000,
        currency: 'GBP',
        customerEmail: 'a@example.com',
        successUrl: 'https://glow.example.com/ok',
        cancelUrl: 'https://glow.example.com/no',
        expiresAt: 1_800_000_000,
      },
      fetcher,
    );
    expect(session).toEqual({
      id: 'cs_test_1',
      url: 'https://checkout.stripe.com/c/pay/cs_test_1',
    });
    expect(calls[0]?.url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${config.secretKey}`,
    );
    const sent = new URLSearchParams(String(calls[0]?.init.body));
    expect(sent.get('mode')).toBe('payment');
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('5000');
    expect(sent.get('line_items[0][price_data][currency]')).toBe('gbp');
    expect(sent.get('metadata[appointment_id]')).toBe('01APPT');
    expect(sent.get('client_reference_id')).toBe('01APPT');
  });

  it('hides the provider’s own error text from the client', async () => {
    const fetcher = (async () =>
      new Response(
        JSON.stringify({ error: { message: 'Invalid API Key provided: sk_test_***' } }),
        {
          status: 401,
        },
      )) as unknown as typeof fetch;
    await expect(
      createCheckoutSession(
        config,
        {
          appointmentId: 'a',
          tenantId: 't',
          productName: 'x',
          amountMinor: 100,
          currency: 'USD',
          customerEmail: 'a@example.com',
          successUrl: 'https://x.test',
          cancelUrl: 'https://x.test',
          expiresAt: 1,
        },
        fetcher,
      ),
    ).rejects.toThrow(/refused this payment/);
  });
});
