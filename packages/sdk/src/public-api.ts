import type {
  BookingForms,
  SubmitFormInput,
  Checkout,
  ClientBooking,
  Customer,
  CustomerSession,
  CustomerSignupInput,
  Availability,
  AvailabilityDays,
  ClientDetails,
  Hold,
  PaymentMethod,
  PromoCheck,
  PublicBranch,
  PublicProfile,
  PublicTenant,
  Service,
} from '@platform/contracts';
import { HttpClient, type ClientOptions } from './client';

export interface PublicStaff {
  id: string;
  branchId: string;
  displayName: string;
  title: string | null;
  bio: string | null;
  photo: string | null;
}

/** What the client gets back after booking, including the key for their manage link. */
export type BookingConfirmation = ClientBooking;

/** Calls used by the public booking site. No sign-in needed. */
export const createPublicApi = (options: ClientOptions & { tenant: string }) => {
  const http = new HttpClient(options);
  return {
    tenant: () => http.get<PublicTenant>('/v1/public/tenant'),
    profile: () => http.get<PublicProfile>('/v1/public/profile'),
    /** Open locations, main branch first. */
    branches: () => http.get<PublicBranch[]>('/v1/public/branches'),
    /** With a branch: priced at that branch, in its currency, with only its team. */
    services: (branchId?: string) => http.get<Service[]>('/v1/public/services', { branchId }),
    staff: (branchId?: string) => http.get<PublicStaff[]>('/v1/public/staff', { branchId }),
    availability: (
      serviceId: string,
      date: string,
      staffId?: string,
      packageId?: string,
      branchId?: string,
    ) =>
      http.get<Availability>('/v1/public/availability', {
        serviceId,
        date,
        staffId,
        packageId,
        branchId,
      }),
    availabilityDays: (
      serviceId: string,
      staffId?: string,
      packageId?: string,
      branchId?: string,
    ) =>
      http.get<AvailabilityDays>('/v1/public/availability/days', {
        serviceId,
        staffId,
        packageId,
        branchId,
      }),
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
    /** Consent, medical and other forms for one booking. */
    bookingForms: (id: string, key: string) =>
      http.get<BookingForms>(`/v1/public/my-bookings/${id}/forms`, { key }),
    submitForm: (id: string, templateId: string, input: SubmitFormInput) =>
      http.post<BookingForms>(`/v1/public/my-bookings/${id}/forms/${templateId}`, input),
    /** The booking as an .ics file; phones open it straight in their calendar app. */
    calendarUrl: (id: string, key: string) =>
      http.href(`/v1/public/my-bookings/${id}/calendar.ics`, { key, tenant: options.tenant }),
    liveUrl: () => http.socketUrl('/v1/public/realtime', { tenant: options.tenant }),

    /* Client accounts (optional; booking works without one). Signed-in calls use getToken. */
    signUp: (
      input: Omit<CustomerSignupInput, 'marketingConsent'> & { marketingConsent?: boolean },
    ) => http.post<CustomerSession>('/v1/public/account/signup', input),
    logIn: (email: string, password: string) =>
      http.post<CustomerSession>('/v1/public/account/login', { email, password }),
    forgotPassword: (email: string) =>
      http.post<{ sent: boolean }>('/v1/public/account/forgot', { email }),
    resetPassword: (token: string, password: string) =>
      http.post<CustomerSession>('/v1/public/account/reset', { token, password }),
    verifyEmail: (token: string) => http.post<Customer>('/v1/public/account/verify', { token }),
    resendVerification: () =>
      http.post<{ sent: boolean }>('/v1/public/account/resend-verification'),
    account: () => http.get<Customer>('/v1/public/account/me'),
    uploadAccountPhoto: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return http.upload<Customer>('/v1/public/account/photo', form);
    },
    removeAccountPhoto: () => http.delete<Customer>('/v1/public/account/photo'),
    updateAccount: (input: { name: string; phone: string }) =>
      http.put<Customer>('/v1/public/account/me', input),
    accountBookings: () => http.get<ClientBooking[]>('/v1/public/account/bookings'),
  };
};
export type PublicApi = ReturnType<typeof createPublicApi>;
