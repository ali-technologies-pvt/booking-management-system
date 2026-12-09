import { describe, expect, it } from 'vitest';
import { formatWhen, textMessage, type BookingDetails } from '../src/messages';

const base: BookingDetails = {
  businessName: 'Glow Aesthetics',
  country: 'PK',
  timeZone: 'Asia/Karachi',
  clientName: 'Fatima Ali',
  clientPhone: '+923001234567',
  clientEmail: 'fatima@example.com',
  serviceName: 'HydraFacial',
  staffName: 'Dr. Sara',
  startsAt: Date.UTC(2026, 11, 1, 6, 0), // 11:00 in Karachi
};

describe('messages', () => {
  it('shows the time in the clinic timezone', () => {
    expect(formatWhen(base)).toContain('11:00');
  });

  it('uses 24-hour time in the UK and 12-hour in the US', () => {
    const london = formatWhen({
      ...base,
      country: 'GB',
      timeZone: 'Europe/London',
      startsAt: Date.UTC(2026, 11, 1, 15, 0),
    });
    expect(london).toContain('15:00');
    const newYork = formatWhen({
      ...base,
      country: 'US',
      timeZone: 'America/New_York',
      startsAt: Date.UTC(2026, 11, 1, 15, 0),
    });
    expect(newYork).toMatch(/10:00\s?AM/);
  });

  it('sends the forms link instead of the change link when forms are due', () => {
    const text = textMessage('confirmation', {
      ...base,
      manageUrl: 'https://x.com/b/1/k',
      formsDue: 1,
      formsUrl: 'https://x.com/b/1/k#forms',
    });
    expect(text).toContain('Please fill in your form before your visit: https://x.com/b/1/k#forms');
    expect(text).not.toContain('Need to change it?');
  });

  it('greets by first name and names the service, person and place', () => {
    const text = textMessage('confirmation', base);
    expect(text.startsWith('Hi Fatima,')).toBe(true);
    expect(text).toContain('HydraFacial');
    expect(text).toContain('Dr. Sara');
    expect(text).toContain('Glow Aesthetics');
  });

  it('adds the private manage link when there is one', () => {
    const manageUrl = 'https://glow.yourdomain.com/bookings/01A/key';
    expect(textMessage('confirmation', { ...base, manageUrl })).toContain(manageUrl);
    expect(textMessage('reminder_24h', { ...base, manageUrl })).toContain(manageUrl);
    expect(textMessage('reminder_24h', base)).toContain('reply to this message');
    expect(textMessage('cancellation', { ...base, manageUrl })).not.toContain(manageUrl);
  });
});
