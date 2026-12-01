import { describe, expect, it } from 'vitest';
import { allowedStatusChanges, appointmentStatusSchema } from './booking';
import { can } from './auth';
import { serviceInputSchema } from './catalog';
import { phoneSchema, slugSchema } from './common';
import { smsConfigSchema } from './integrations';
import { clientPortalUrl, manageBookingUrl } from './links';
import { amountDueNow, stripeConfigSchema } from './payments';

describe('appointment status rules', () => {
  it('ends every path in a final state, with no way back', () => {
    for (const status of appointmentStatusSchema.options) {
      for (const next of allowedStatusChanges[status]) {
        expect(next).not.toBe(status);
        expect(allowedStatusChanges[next]).not.toContain(status);
      }
    }
    expect(allowedStatusChanges.completed).toEqual([]);
    expect(allowedStatusChanges.cancelled).toEqual([]);
  });
});

describe('roles', () => {
  it('lets only the owner change settings', () => {
    expect(can('owner', 'manageSettings')).toBe(true);
    expect(can('manager', 'manageSettings')).toBe(false);
  });

  it('keeps practitioners out of the client list', () => {
    expect(can('practitioner', 'manageBookings')).toBe(false);
    expect(can('receptionist', 'manageBookings')).toBe(true);
  });
});

describe('service input', () => {
  const base = { name: 'Hydrafacial', durationMin: 60, priceMinor: 9500 };

  it('fills sensible defaults', () => {
    const parsed = serviceInputSchema.parse(base);
    expect(parsed).toMatchObject({ depositType: 'none', active: true, staffIds: [] });
  });

  it('refuses a deposit larger than the price', () => {
    const result = serviceInputSchema.safeParse({
      ...base,
      depositType: 'fixed',
      depositValue: 10_000,
    });
    expect(result.success).toBe(false);
  });

  it('refuses a percent deposit above 100', () => {
    const result = serviceInputSchema.safeParse({
      ...base,
      depositType: 'percent',
      depositValue: 150,
    });
    expect(result.success).toBe(false);
  });
});

describe('common formats', () => {
  it('accepts international phone numbers from all three markets', () => {
    for (const phone of ['+923001234567', '+447700900123', '+14155550100']) {
      expect(phoneSchema.safeParse(phone).success).toBe(true);
    }
    expect(phoneSchema.safeParse('03001234567').success).toBe(false);
  });

  it('lower-cases booking links and rejects odd characters', () => {
    expect(slugSchema.parse('Glow-Clinic')).toBe('glow-clinic');
    expect(slugSchema.safeParse('-glow').success).toBe(false);
    expect(slugSchema.safeParse('gl').success).toBe(false);
  });

  it("keeps the platform's own subdomains out of reach", () => {
    expect(slugSchema.safeParse('admin').success).toBe(false);
    expect(slugSchema.safeParse('API').success).toBe(false);
    expect(slugSchema.safeParse('admin-clinic').success).toBe(true);
  });

  it('checks the Twilio account SID shape', () => {
    const good = {
      provider: 'twilio',
      accountSid: `AC${'a'.repeat(32)}`,
      authToken: 'x'.repeat(32),
      from: '+447700900000',
    };
    expect(smsConfigSchema.safeParse(good).success).toBe(true);
    expect(smsConfigSchema.safeParse({ ...good, accountSid: 'AC123' }).success).toBe(false);
  });

  it('builds Client Portal links for production and local development', () => {
    expect(clientPortalUrl('https://yourdomain.com', 'glow')).toBe('https://glow.yourdomain.com/');
    // One domain for everything: each business is a path.
    expect(clientPortalUrl('https://booking.example.com/b', 'glow')).toBe(
      'https://booking.example.com/b/glow',
    );
    expect(clientPortalUrl('https://booking.example.com/b/', 'glow', '/bookings/1/k')).toBe(
      'https://booking.example.com/b/glow/bookings/1/k',
    );
    expect(clientPortalUrl('https://booking-client.acme.workers.dev', 'glow')).toBe(
      'https://booking-client.acme.workers.dev/?tenant=glow',
    );
    expect(clientPortalUrl('http://localhost:5173', 'glow', '/bookings')).toBe(
      'http://localhost:5173/bookings?tenant=glow',
    );
    expect(manageBookingUrl('https://yourdomain.com', 'glow', '01A', 'key')).toBe(
      'https://glow.yourdomain.com/bookings/01A/key',
    );
  });

  it('works out what a client pays now by card', () => {
    const base = { priceMinor: 10_000 };
    expect(amountDueNow({ ...base, depositType: 'none', depositValue: 0 })).toBe(10_000);
    expect(amountDueNow({ ...base, depositType: 'fixed', depositValue: 2_500 })).toBe(2_500);
    expect(amountDueNow({ ...base, depositType: 'percent', depositValue: 25 })).toBe(2_500);
    expect(amountDueNow({ priceMinor: 999, depositType: 'percent', depositValue: 33 })).toBe(330);
    expect(amountDueNow({ ...base, depositType: 'fixed', depositValue: 99_999 })).toBe(10_000);
  });

  it('only accepts Stripe keys that look like Stripe keys', () => {
    const good = { secretKey: 'sk_test_abcdefghij1234', webhookSecret: 'whsec_abcdefghij1234' };
    expect(stripeConfigSchema.safeParse(good).success).toBe(true);
    expect(
      stripeConfigSchema.safeParse({ ...good, secretKey: 'pk_test_abcdefghij1234' }).success,
    ).toBe(false);
    expect(stripeConfigSchema.safeParse({ ...good, webhookSecret: 'abc' }).success).toBe(false);
  });
});
