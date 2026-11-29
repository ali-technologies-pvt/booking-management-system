import type {
  Checkout,
  ClientBooking,
  Availability,
  ClientDetails,
  Hold,
  PaymentMethod,
  PromoCheck,
  PublicProfile,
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

/** What the client gets back after booking, including the key for their manage link. */
export type BookingConfirmation = ClientBooking;

/** Calls used by the public booking site. No sign-in needed. */
export const createPublicApi = (options: ClientOptions & { tenant: string }) => {
  const http = new HttpClient(options);
  return {
    tenant: () => http.get<PublicTenant>('/v1/public/tenant'),
    profile: () => http.get<PublicProfile>('/v1/public/profile'),
    services: () => http.get<Service[]>('/v1/public/services'),
    staff: () => http.get<PublicStaff[]>('/v1/public/staff'),
    availability: (serviceId: string, date: string, staffId?: string, packageId?: string) =>
      http.get<Availability>('/v1/public/availability', { serviceId, date, staffId, packageId }),
    hold: (input: { serviceId: string; packageId?: string; staffId: string; startsAt: string }) =>
      http.post<Hold>('/v1/public/holds', input),
    releaseHold: (holdId: string, staffId: string) =>
      http.delete<undefined>(`/v1/public/holds/${holdId}`, { staffId }),
    book: (input: {
      holdId: string;
      staffId: string;
      packageId?: string | null;
      client: ClientDetails;
      notes: string | null;
      paymentMethod: PaymentMethod;
      promoCode?: string | null;
    }) => http.post<BookingConfirmation>('/v1/public/bookings', input),
    /** The price after a promo code, without using the code up. */
    checkPromo: (serviceId: string, code: string, packageId?: string) =>
      http.get<PromoCheck>('/v1/public/promotions/check', { serviceId, code, packageId }),
    /** One booking through its private link. */
    myBooking: (id: string, key: string) =>
      http.get<ClientBooking>(`/v1/public/my-bookings/${id}`, { key }),
    cancelBooking: (id: string, key: string) =>
      http.post<ClientBooking>(`/v1/public/my-bookings/${id}/cancel`, { key }),
    /** Starts the hosted payment page for a card booking and returns where to send the client. */
    payBooking: (id: string, key: string) =>
      http.post<Checkout>(`/v1/public/my-bookings/${id}/pay`, { key }),
    rescheduleBooking: (id: string, key: string, startsAt: string) =>
      http.post<ClientBooking>(`/v1/public/my-bookings/${id}/reschedule`, { key, startsAt }),
    liveUrl: () => http.socketUrl('/v1/public/realtime', { tenant: options.tenant }),
  };
};
export type PublicApi = ReturnType<typeof createPublicApi>;
