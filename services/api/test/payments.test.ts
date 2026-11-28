import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Checkout, ClientBooking, Hold, IntegrationStatus } from '@platform/contracts';
import { signStripePayload } from '../src/modules/payments/stripe';
import { exports } from 'cloudflare:workers';
import { call, client, nextWeek, setUpClinic, signUp } from './helpers';

const keys = { secretKey: 'sk_test_abcdefghij1234', webhookSecret: 'whsec_abcdefghij1234' };

afterEach(() => vi.restoreAllMocks());

/** A UK business with one practitioner and a service that takes a deposit. */
const setUpUkClinic = async (deposit: { depositType: string; depositValue: number }) => {
  const { token, slug, session } = await signUp({ country: 'GB', timezone: 'Europe/London' });
  const staff = await call<{ id: string }>('/v1/staff', {
    token,
    body: { displayName: 'Dr. Sara' },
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
      priceMinor: 10_000,
      staffIds: [staff.data.id],
      ...deposit,
    },
  });
  return {
    token,
    slug,
    tenantId: session.tenant.id,
    staffId: staff.data.id,
    serviceId: service.data.id,
  };
};

type UkClinic = Awaited<ReturnType<typeof setUpUkClinic>>;

const connectStripe = (clinic: { token: string }) =>
  call<IntegrationStatus>('/v1/settings/integrations/stripe', {
    token: clinic.token,
    method: 'PUT',
    body: keys,
  });

/** Books a card booking the way the Client Portal does, next week. */
const bookByCard = async (clinic: UkClinic) => {
  const date = nextWeek();
  // Take a real slot from availability, so the test does not depend on London's clock changes.
  const availability = await call<{ slots: { startsAt: string }[] }>(
    `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
    { tenant: clinic.slug },
  );
  const startsAt = availability.data.slots[4]?.startsAt ?? '';
  const hold = await call<Hold>('/v1/public/holds', {
    tenant: clinic.slug,
    body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
  });
  return call<ClientBooking>('/v1/public/bookings', {
    tenant: clinic.slug,
    body: { holdId: hold.data.holdId, staffId: clinic.staffId, client, paymentMethod: 'card' },
  });
};

const stripeReturns = (session: { id: string; url: string }) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (String(input).startsWith('https://api.stripe.com/v1/checkout/sessions/')) {
      return new Response('{}', { status: 200 });
    }
    return new Response(JSON.stringify(session), { status: 200 });
  });

const webhook = async (
  tenantId: string,
  event: object,
  options: { secret?: string; signed?: boolean } = {},
) => {
  const body = JSON.stringify(event);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.signed !== false) {
    headers['Stripe-Signature'] = await signStripePayload(
      body,
      options.secret ?? keys.webhookSecret,
    );
  }
  const response = await exports.default.fetch(
    `https://api.localhost/v1/webhooks/stripe/${tenantId}`,
    {
      method: 'POST',
      headers,
      body,
    },
  );
  return response.status;
};

const completed = (sessionId: string, amount: number, currency = 'gbp') => ({
  id: 'evt_1',
  type: 'checkout.session.completed',
  data: { object: { id: sessionId, payment_status: 'paid', amount_total: amount, currency } },
});

describe('online payments with Stripe', () => {
  it('keeps secret keys private and only accepts Stripe for US and UK businesses', async () => {
    const uk = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    const saved = await connectStripe(uk);
    expect(saved.status).toBe(200);
    expect(saved.data.summary).toContain('Test mode');
    expect(JSON.stringify(saved.data)).not.toContain(keys.secretKey);
    const list = await call<IntegrationStatus[]>('/v1/settings/integrations', { token: uk.token });
    expect(list.data.find((i) => i.kind === 'stripe')?.connected).toBe(true);
    expect(JSON.stringify(list.data)).not.toContain('abcdefghij1234');

    const pk = await setUpClinic();
    expect((await connectStripe(pk)).status).toBe(400);
    const bad = await call('/v1/settings/integrations/stripe', {
      token: uk.token,
      method: 'PUT',
      body: { secretKey: 'not-a-key', webhookSecret: keys.webhookSecret },
    });
    expect(bad.status).toBe(400);
  });

  it('offers card payment only after Stripe is connected', async () => {
    const uk = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    const before = await call<{ onlinePayments: boolean }>('/v1/public/tenant', {
      tenant: uk.slug,
    });
    expect(before.data.onlinePayments).toBe(false);
    expect((await bookByCard(uk)).status).toBe(400);

    await connectStripe(uk);
    const after = await call<{ onlinePayments: boolean }>('/v1/public/tenant', { tenant: uk.slug });
    expect(after.data.onlinePayments).toBe(true);
  });

  it('holds the booking until Stripe confirms the deposit, then confirms it', async () => {
    const uk = await setUpUkClinic({ depositType: 'percent', depositValue: 25 });
    await connectStripe(uk);

    const booked = await bookByCard(uk);
    expect(booked.status).toBe(201);
    expect(booked.data.status).toBe('pending_payment');
    expect(booked.data.payment).toEqual({ dueMinor: 2_500, paid: false });

    const fetchSpy = stripeReturns({
      id: 'cs_test_42',
      url: 'https://checkout.stripe.com/c/pay/cs_test_42',
    });
    const pay = await call<Checkout>(`/v1/public/my-bookings/${booked.data.id}/pay`, {
      tenant: uk.slug,
      body: { key: booked.data.linkKey },
    });
    expect(pay.status).toBe(200);
    expect(pay.data.url).toBe('https://checkout.stripe.com/c/pay/cs_test_42');
    const sent = new URLSearchParams(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('2500');
    expect(sent.get('success_url')).toContain(`/bookings/${booked.data.id}/${booked.data.linkKey}`);

    // A payment of the wrong amount does not confirm the booking.
    expect(await webhook(uk.tenantId, completed('cs_test_42', 100))).toBe(200);
    const mismatch = await call<ClientBooking>(
      `/v1/public/my-bookings/${booked.data.id}?key=${booked.data.linkKey}`,
      { tenant: uk.slug },
    );
    expect(mismatch.data.status).toBe('pending_payment');

    // The right amount confirms it, and a repeated delivery changes nothing.
    // (A second session id stands in for the retried payment page.)
    stripeReturns({ id: 'cs_test_43', url: 'https://checkout.stripe.com/c/pay/cs_test_43' });
    await call(`/v1/public/my-bookings/${booked.data.id}/pay`, {
      tenant: uk.slug,
      body: { key: booked.data.linkKey },
    });
    expect(await webhook(uk.tenantId, completed('cs_test_43', 2_500))).toBe(200);
    expect(await webhook(uk.tenantId, completed('cs_test_43', 2_500))).toBe(200);
    const paid = await call<ClientBooking>(
      `/v1/public/my-bookings/${booked.data.id}?key=${booked.data.linkKey}`,
      { tenant: uk.slug },
    );
    expect(paid.data).toMatchObject({
      status: 'confirmed',
      payment: { dueMinor: 2_500, paid: true },
    });
  });

  it('charges the full price when the service has no deposit', async () => {
    const uk = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    await connectStripe(uk);
    const booked = await bookByCard(uk);
    expect(booked.data.payment?.dueMinor).toBe(10_000);
  });

  it('refuses webhooks that are unsigned, wrongly signed, or for another business', async () => {
    const uk = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    await connectStripe(uk);
    const booked = await bookByCard(uk);
    stripeReturns({ id: 'cs_test_77', url: 'https://checkout.stripe.com/c/pay/cs_test_77' });
    await call(`/v1/public/my-bookings/${booked.data.id}/pay`, {
      tenant: uk.slug,
      body: { key: booked.data.linkKey },
    });
    const event = completed('cs_test_77', 10_000);

    expect(await webhook(uk.tenantId, event, { signed: false })).toBe(400);
    expect(await webhook(uk.tenantId, event, { secret: 'whsec_someoneelse12345' })).toBe(400);
    const other = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    expect(await webhook(other.tenantId, event)).toBe(404); // no Stripe connected there
    await connectStripe(other);
    expect(await webhook(other.tenantId, event)).toBe(200); // verified, but not their payment: ignored

    const still = await call<ClientBooking>(
      `/v1/public/my-bookings/${booked.data.id}?key=${booked.data.linkKey}`,
      { tenant: uk.slug },
    );
    expect(still.data.status).toBe('pending_payment');
  });

  it('does not start a payment for a pay-at-clinic booking', async () => {
    const uk = await setUpUkClinic({ depositType: 'none', depositValue: 0 });
    await connectStripe(uk);
    const date = nextWeek();
    const availability = await call<{ slots: { startsAt: string }[] }>(
      `/v1/public/availability?serviceId=${uk.serviceId}&date=${date}`,
      { tenant: uk.slug },
    );
    const hold = await call<Hold>('/v1/public/holds', {
      tenant: uk.slug,
      body: {
        serviceId: uk.serviceId,
        staffId: uk.staffId,
        startsAt: availability.data.slots[0]?.startsAt,
      },
    });
    const booked = await call<ClientBooking>('/v1/public/bookings', {
      tenant: uk.slug,
      body: { holdId: hold.data.holdId, staffId: uk.staffId, client },
    });
    expect(booked.data.payment).toBeNull();
    const pay = await call(`/v1/public/my-bookings/${booked.data.id}/pay`, {
      tenant: uk.slug,
      body: { key: booked.data.linkKey },
    });
    expect(pay.status).toBe(409);
  });
});
