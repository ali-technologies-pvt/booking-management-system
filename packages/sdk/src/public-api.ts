import type {
  Appointment,
  Availability,
  ClientDetails,
  Hold,
  PaymentMethod,
  PublicTenant,
  Service,
} from '@platform/contracts';
import { HttpClient, type ClientOptions } from './client';

export interface PublicStaff {
  id: string;
  displayName: string;
  title: string | null;
  bio: string | null;
}

export type BookingConfirmation = Pick<
  Appointment,
  | 'id'
  | 'status'
  | 'startsAt'
  | 'endsAt'
  | 'service'
  | 'staff'
  | 'priceMinor'
  | 'currency'
  | 'paymentMethod'
>;

/** Calls used by the public booking site. No sign-in needed. */
export const createPublicApi = (options: ClientOptions & { tenant: string }) => {
  const http = new HttpClient(options);
  return {
    tenant: () => http.get<PublicTenant>('/v1/public/tenant'),
    services: () => http.get<Service[]>('/v1/public/services'),
    staff: () => http.get<PublicStaff[]>('/v1/public/staff'),
    availability: (serviceId: string, date: string, staffId?: string) =>
      http.get<Availability>('/v1/public/availability', { serviceId, date, staffId }),
    hold: (input: { serviceId: string; staffId: string; startsAt: string }) =>
      http.post<Hold>('/v1/public/holds', input),
    releaseHold: (holdId: string, staffId: string) =>
      http.delete<undefined>(`/v1/public/holds/${holdId}`, { staffId }),
    book: (input: {
      holdId: string;
      staffId: string;
      client: ClientDetails;
      notes: string | null;
      paymentMethod: PaymentMethod;
    }) => http.post<BookingConfirmation>('/v1/public/bookings', input),
    liveUrl: () => http.socketUrl('/v1/public/realtime', { tenant: options.tenant }),
  };
};
export type PublicApi = ReturnType<typeof createPublicApi>;
