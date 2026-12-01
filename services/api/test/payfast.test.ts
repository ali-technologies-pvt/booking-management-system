import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Checkout, ClientBooking, Hold, IntegrationStatus } from '@platform/contracts';
import { exports } from 'cloudflare:workers';
import {
  payfastAmount,
  payfastOrderDate,
  payfastValidationHash,
} from '../src/modules/payments/payfast';
import { call, client, nextWeek, setUpClinic } from './helpers';

const keys = {
  merchantId: '102',
  merchantName: 'Glow Clinic',
  securedKey: 'zWHjBp2AlttNu1sK',
};

afterEach(() => vi.restoreAllMocks());

type Clinic = Awaited<ReturnType<typeof setUpClinic>>;

const connectPayfast = (clinic: { token: string }, body: object = keys) =>
  call<IntegrationStatus>('/v1/settings/integrations/payfast', {
    token: clinic.token,
    method: 'PUT',
    body,
  });

const bookOnline = async (clinic: Clinic) => {
  const date = nextWeek();
  const availability = await call<{ slots: { startsAt: string }[] }>(
    `/v1/public/availability?serviceId=${clinic.serviceId}&date=${date}`,
    { tenant: clinic.slug },
  );
  const startsAt = availability.data.slots[2]?.startsAt ?? '';
  const hold = await call<Hold>('/v1/public/holds', {
    tenant: clinic.slug,
    body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
  });
  return call<ClientBooking>('/v1/public/bookings', {
    tenant: clinic.slug,
    body: { holdId: hold.data.holdId, staffId: clinic.staffId, client, paymentMethod: 'card' },
  });
};

const payfastGivesToken = (token = 'tok_123') =>
  vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () =>
      Response.json({ MERCHANT_ID: keys.merchantId, ACCESS_TOKEN: token }),
    );

const startPayment = async (clinic: Clinic, booked: ClientBooking) =>
  call<Checkout>(`/v1/public/my-bookings/${booked.id}/pay`, {
    tenant: clinic.slug,
    body: { key: booked.linkKey },
  });

const result = async (basketId: string, errCode: string, securedKey = keys.securedKey) => ({
  basket_id: basketId,
  err_code: errCode,
  err_msg: errCode === '000' ? 'Success' : 'Declined',
  transaction_id: 'T-1',
  validation_hash: await payfastValidationHash(
    { ...keys, securedKey, testMode: false },
    basketId,
    errCode,
  ),
});

const notify = async (tenantId: string, params: Record<string, string>) =>
  (
    await exports.default.fetch(
      `https://api.localhost/v1/webhooks/payfast/${tenantId}?${new URLSearchParams(params)}`,
    )
  ).status;

const myBooking = (clinic: Clinic, booked: ClientBooking) =>
  call<ClientBooking>(`/v1/public/my-bookings/${booked.id}?key=${booked.linkKey}`, {
    tenant: clinic.slug,
  });

describe('online payments with PayFast (Pakistan)', () => {
  it('formats amounts and dates the way PayFast expects', () => {
    expect(payfastAmount(1_500_000)).toBe('15000');
    expect(payfastAmount(150_050)).toBe('1500.50');
    expect(payfastOrderDate(Date.UTC(2026, 10, 29, 13, 5, 9))).toBe('2026-11-29 18:05:09');
  });

  it('is only for Pakistan businesses and keeps the secured key private', async () => {
    const pk = await setUpClinic();
    const before = await call<{ onlinePayments: boolean }>('/v1/public/tenant', {
      tenant: pk.slug,
    });
    expect(before.data.onlinePayments).toBe(false);

    const saved = await connectPayfast(pk);
    expect(saved.status).toBe(200);
    expect(saved.data.summary).toContain('merchant 102');
    expect(JSON.stringify(saved.data)).not.toContain(keys.securedKey);
    const after = await call<{ onlinePayments: boolean }>('/v1/public/tenant', {
      tenant: pk.slug,
    });
    expect(after.data.onlinePayments).toBe(true);

    expect((await connectPayfast(pk, { ...keys, merchantId: 'abc' })).status).toBe(400);
  });

  it('sends the client to PayFast and confirms the booking when PayFast says paid', async () => {
    const pk = await setUpClinic();
    await connectPayfast(pk);
    const booked = await bookOnline(pk);
    expect(booked.status).toBe(201);
    expect(booked.data.status).toBe('pending_payment');

    const fetchSpy = payfastGivesToken();
    const pay = await startPayment(pk, booked.data);
    expect(pay.status).toBe(200);
    expect(pay.data.url).toBe('https://ipg1.apps.net.pk/Ecommerce/api/Transaction/PostTransaction');
    const fields = pay.data.fields ?? {};
    expect(fields).toMatchObject({
      MERCHANT_ID: '102',
      TOKEN: 'tok_123',
      TXNAMT: '15000',
      CURRENCY_CODE: 'PKR',
      CUSTOMER_MOBILE_NO: '923001234567',
    });
    expect(JSON.stringify(fields)).not.toContain(keys.securedKey);
    const tokenRequest = new URLSearchParams(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(tokenRequest.get('BASKET_ID')).toBe(fields.BASKET_ID);
    expect(tokenRequest.get('TXNAMT')).toBe('15000');
    const basketId = fields.BASKET_ID ?? '';

    // A forged "paid" without the right hash changes nothing.
    expect(await notify(pk.session.tenant.id, await result(basketId, '000', 'wrong-key'))).toBe(
      400,
    );
    expect((await myBooking(pk, booked.data)).data.status).toBe('pending_payment');

    // The browser comes back with a verified result: paid, and sent to the booking.
    const back = await exports.default.fetch(
      `https://api.localhost/v1/payfast/return/${pk.session.tenant.id}?${new URLSearchParams(await result(basketId, '000'))}`,
      { redirect: 'manual' },
    );
    expect(back.status).toBe(302);
    expect(back.headers.get('Location')).toContain(`/bookings/${booked.data.id}/`);
    expect(back.headers.get('Location')).toContain('paid=1');

    // PayFast's own notification arrives too; nothing changes the second time.
    expect(await notify(pk.session.tenant.id, await result(basketId, '000'))).toBe(200);
    expect((await myBooking(pk, booked.data)).data).toMatchObject({
      status: 'confirmed',
      payment: { paid: true },
    });
  });

  it('leaves the booking waiting when the payment fails', async () => {
    const pk = await setUpClinic();
    await connectPayfast(pk);
    const booked = await bookOnline(pk);
    payfastGivesToken();
    const pay = await startPayment(pk, booked.data);
    const basketId = pay.data.fields?.BASKET_ID ?? '';

    const back = await exports.default.fetch(
      `https://api.localhost/v1/payfast/return/${pk.session.tenant.id}?${new URLSearchParams(await result(basketId, '97'))}`,
      { redirect: 'manual' },
    );
    expect(back.headers.get('Location')).toContain('payment=failed');
    expect((await myBooking(pk, booked.data)).data.status).toBe('pending_payment');
  });

  it('tells the client plainly when PayFast refuses the merchant details', async () => {
    const pk = await setUpClinic();
    await connectPayfast(pk);
    const booked = await bookOnline(pk);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ error: 'invalid' }, { status: 401 }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pay = await startPayment(pk, booked.data);
    expect(pay.status).toBe(500);
  });
});
