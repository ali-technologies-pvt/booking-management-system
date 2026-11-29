import { describe, expect, it } from 'vitest';
import type { ClientBooking, Hold, Promotion, PromoCheck } from '@platform/contracts';
import { call, client, karachi, nextWeek, setUpClinic } from './helpers';

type Clinic = Awaited<ReturnType<typeof setUpClinic>>;

const addCode = (clinic: Clinic, body: Record<string, unknown>) =>
  call<Promotion>('/v1/promotions', { token: clinic.token, body });

/** Books 60 minutes at the given Karachi hour with an optional promo code. */
const book = async (clinic: Clinic, hour: string, promoCode: string | null) => {
  const startsAt = karachi(nextWeek(), `${hour}:00`);
  const hold = await call<Hold>('/v1/public/holds', {
    tenant: clinic.slug,
    body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
  });
  return call<ClientBooking>('/v1/public/bookings', {
    tenant: clinic.slug,
    body: { holdId: hold.data.holdId, staffId: clinic.staffId, client, promoCode },
  });
};

const check = (clinic: Clinic, code: string) =>
  call<PromoCheck>(`/v1/public/promotions/check?serviceId=${clinic.serviceId}&code=${code}`, {
    tenant: clinic.slug,
  });

describe('promo codes', () => {
  it('lets the owner create, change and remove codes, and keeps names unique', async () => {
    const clinic = await setUpClinic();
    const made = await addCode(clinic, { code: 'welcome10', discountType: 'percent', value: 10 });
    expect(made.status).toBe(201);
    expect(made.data).toMatchObject({
      code: 'WELCOME10',
      active: true,
      usedCount: 0,
      maxUses: null,
    });

    expect(
      (await addCode(clinic, { code: 'WELCOME10', discountType: 'fixed', value: 500 })).status,
    ).toBe(400);
    expect(
      (await addCode(clinic, { code: 'BIG', discountType: 'percent', value: 150 })).status,
    ).toBe(400);
    expect((await addCode(clinic, { code: 'x', discountType: 'fixed', value: 5 })).status).toBe(
      400,
    );

    const changed = await call<Promotion>(`/v1/promotions/${made.data.id}`, {
      token: clinic.token,
      method: 'PUT',
      body: { code: 'WELCOME15', discountType: 'percent', value: 15, active: false },
    });
    expect(changed.data).toMatchObject({ code: 'WELCOME15', value: 15, active: false });
    const list = await call<Promotion[]>('/v1/promotions', { token: clinic.token });
    expect(list.data.map((p) => p.code)).toEqual(['WELCOME15']);
    expect(
      (await call(`/v1/promotions/${made.data.id}`, { token: clinic.token, method: 'DELETE' }))
        .status,
    ).toBe(204);
    expect((await call<Promotion[]>('/v1/promotions', { token: clinic.token })).data).toEqual([]);
  });

  it('keeps one business’s codes away from another', async () => {
    const a = await setUpClinic();
    const b = await setUpClinic();
    await addCode(a, { code: 'ONLYA', discountType: 'percent', value: 20 });
    expect((await check(a, 'ONLYA')).data.valid).toBe(true);
    expect((await check(b, 'ONLYA')).data.valid).toBe(false);
    expect((await call('/v1/promotions')).status).toBe(401);
  });

  it('shows the new price, and says the same thing for every kind of invalid code', async () => {
    const clinic = await setUpClinic(); // price 1,500,000
    await addCode(clinic, { code: 'TENOFF', discountType: 'percent', value: 10 });
    await addCode(clinic, { code: 'OFF500', discountType: 'fixed', value: 500_000 });
    await addCode(clinic, { code: 'HUGE', discountType: 'fixed', value: 9_000_000 });
    await addCode(clinic, { code: 'PAUSED', discountType: 'percent', value: 10, active: false });
    await addCode(clinic, {
      code: 'OLD',
      discountType: 'percent',
      value: 10,
      endsAt: '2020-01-01T00:00:00.000Z',
    });
    await addCode(clinic, {
      code: 'SOON',
      discountType: 'percent',
      value: 10,
      startsAt: '2099-01-01T00:00:00.000Z',
    });

    expect((await check(clinic, 'TENOFF')).data).toEqual({
      valid: true,
      discountMinor: 150_000,
      finalPriceMinor: 1_350_000,
    });
    expect((await check(clinic, 'tenoff')).data.valid).toBe(true);
    expect((await check(clinic, 'OFF500')).data.finalPriceMinor).toBe(1_000_000);
    expect((await check(clinic, 'HUGE')).data).toMatchObject({
      discountMinor: 1_500_000,
      finalPriceMinor: 0,
    });
    for (const code of ['PAUSED', 'OLD', 'SOON', 'NOSUCH']) {
      expect((await check(clinic, code)).data).toEqual({
        valid: false,
        discountMinor: 0,
        finalPriceMinor: 1_500_000,
      });
    }
  });

  it('charges the discounted price and counts the use', async () => {
    const clinic = await setUpClinic();
    const code = await addCode(clinic, { code: 'TENOFF', discountType: 'percent', value: 10 });
    const booked = await book(clinic, '10', 'tenoff');
    expect(booked.status).toBe(201);
    expect(booked.data).toMatchObject({ priceMinor: 1_350_000, discountMinor: 150_000 });
    const list = await call<Promotion[]>('/v1/promotions', { token: clinic.token });
    expect(list.data.find((p) => p.id === code.data.id)?.usedCount).toBe(1);

    const plain = await book(clinic, '12', null);
    expect(plain.data).toMatchObject({ priceMinor: 1_500_000, discountMinor: 0 });
    expect((await book(clinic, '14', 'NOSUCH')).status).toBe(400);
  });

  it('stops at the usage limit, even when many clients race for the last use', async () => {
    const clinic = await setUpClinic();
    const code = await addCode(clinic, {
      code: 'LASTONE',
      discountType: 'percent',
      value: 50,
      maxUses: 1,
    });
    const hours = ['09', '10', '11', '12', '13', '14'];
    const holds = await Promise.all(
      hours.map((h) =>
        call<Hold>('/v1/public/holds', {
          tenant: clinic.slug,
          body: {
            serviceId: clinic.serviceId,
            staffId: clinic.staffId,
            startsAt: karachi(nextWeek(), `${h}:00`),
          },
        }),
      ),
    );
    const results = await Promise.all(
      holds.map((hold) =>
        call<ClientBooking>('/v1/public/bookings', {
          tenant: clinic.slug,
          body: { holdId: hold.data.holdId, staffId: clinic.staffId, client, promoCode: 'LASTONE' },
        }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 400)).toHaveLength(5);
    const list = await call<Promotion[]>('/v1/promotions', { token: clinic.token });
    expect(list.data.find((p) => p.id === code.data.id)?.usedCount).toBe(1);
    expect((await check(clinic, 'LASTONE')).data.valid).toBe(false);
  });

  it('does not use up a code when the same booking is sent twice', async () => {
    const clinic = await setUpClinic();
    const code = await addCode(clinic, {
      code: 'TWICE',
      discountType: 'fixed',
      value: 100_000,
      maxUses: 5,
    });
    const startsAt = karachi(nextWeek(), '15:00');
    const hold = await call<Hold>('/v1/public/holds', {
      tenant: clinic.slug,
      body: { serviceId: clinic.serviceId, staffId: clinic.staffId, startsAt },
    });
    const body = { holdId: hold.data.holdId, staffId: clinic.staffId, client, promoCode: 'TWICE' };
    const first = await call<ClientBooking>('/v1/public/bookings', { tenant: clinic.slug, body });
    const second = await call<ClientBooking>('/v1/public/bookings', { tenant: clinic.slug, body });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.data.id).toBe(first.data.id);
    const list = await call<Promotion[]>('/v1/promotions', { token: clinic.token });
    expect(list.data.find((p) => p.id === code.data.id)?.usedCount).toBe(1);
  });
});
