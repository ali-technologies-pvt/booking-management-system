import { bookingEmail, type RenderedEmail } from './booking';

/** A made-up confirmation, so the platform team can see exactly what clients receive. */
export const sampleBookingEmail = (nowMs = Date.now()): RenderedEmail => {
  const start = new Date(nowMs + 2 * 86_400_000);
  start.setUTCHours(10, 30, 0, 0);
  const email = bookingEmail({
    kind: 'confirmation',
    brand: { name: 'Lumière Skin Clinic', color: '#006AD7' },
    country: 'GB',
    timeZone: 'UTC',
    clientName: 'Sara Khan',
    serviceName: 'HydraFacial, Signature',
    staffName: 'Dr. Omar',
    startsAt: start.getTime(),
    endsAt: start.getTime() + 60 * 60_000,
    appointmentId: `sample-${nowMs}`,
    address: '12 Harley Street, London',
    phone: '+44 20 7946 0000',
    manageUrl: 'https://example.com/manage',
    directionsUrl: 'https://www.google.com/maps/search/?api=1&query=12+Harley+Street+London',
    cancellationHours: 24,
  });
  return { ...email, subject: `Test email: ${email.subject}` };
};
