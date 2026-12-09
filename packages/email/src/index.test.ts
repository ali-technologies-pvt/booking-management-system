import { describe, expect, it } from 'vitest';
import {
  accountEmail,
  bookingEmail,
  esc,
  senderWithName,
  timeText,
  type BookingEmailData,
} from '.';

const booking: BookingEmailData = {
  kind: 'confirmation',
  brand: { name: 'Glow <Clinic>', color: '#1b1a1f' },
  country: 'US',
  timeZone: 'America/New_York',
  clientName: 'Ana Ruiz',
  serviceName: 'Facial',
  staffName: 'Dr. Lee',
  startsAt: Date.UTC(2026, 11, 1, 15, 0),
  endsAt: Date.UTC(2026, 11, 1, 16, 0),
  appointmentId: 'A1',
  manageUrl: 'https://example.com/m',
};

describe('emails', () => {
  it('escapes names and keeps only real links', () => {
    expect(esc('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    const html = bookingEmail({
      ...booking,
      directionsUrl: 'javascript:alert(1)',
      address: 'Main St',
    }).html;
    expect(html).toContain('Glow &lt;Clinic&gt;');
    expect(html).not.toContain('javascript:');
  });

  it('shows the time where the business is', () => {
    expect(timeText(booking, booking.startsAt)).toBe('10:00 am');
    expect(timeText({ country: 'GB', timeZone: 'Europe/London' }, booking.startsAt)).toBe('15:00');
  });

  it('puts the business name on the sender', () => {
    expect(senderWithName('Bookings <b@x.com>', 'Glow "Spa"')).toBe('"Glow Spa" <b@x.com>');
    expect(senderWithName('b@x.com', null)).toBe('b@x.com');
  });

  it('attaches a calendar invite, and a cancelling one when cancelled', () => {
    expect(bookingEmail(booking).attachments[0]?.content).toContain('STATUS:CONFIRMED');
    expect(bookingEmail({ ...booking, kind: 'cancellation' }).attachments[0]?.content).toContain(
      'METHOD:CANCEL',
    );
    expect(bookingEmail({ ...booking, kind: 'reminder_2h' }).attachments).toHaveLength(0);
  });

  it('asks for forms that are still to fill in, with the link in both versions', () => {
    const email = bookingEmail({ ...booking, formsDue: 2, formsUrl: 'https://x.com/b/1/k#forms' });
    expect(email.html).toContain('2 forms to complete before your visit');
    expect(email.html).toContain('https://x.com/b/1/k#forms');
    expect(email.text).toContain('your 2 forms before your visit: https://x.com/b/1/k#forms');
    expect(
      bookingEmail({ ...booking, kind: 'cancellation', formsDue: 2, formsUrl: 'https://x.com' })
        .html,
    ).not.toContain('Complete forms');
  });

  it('writes account emails with the link in both versions', () => {
    const email = accountEmail({
      purpose: 'reset',
      brand: booking.brand,
      name: 'Ana',
      link: 'https://x.com/r?t=1',
    });
    expect(email.subject).toBe('Reset your Glow <Clinic> password');
    expect(email.html).toContain('https://x.com/r?t=1');
    expect(email.text).toContain('https://x.com/r?t=1');
  });
});
