import { describe, expect, it } from 'vitest';
import { allowedStatusChanges, appointmentStatusSchema } from './booking';
import { can } from './auth';
import { serviceInputSchema } from './catalog';
import { phoneSchema, slugSchema } from './common';
import { smsConfigSchema } from './integrations';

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
});
