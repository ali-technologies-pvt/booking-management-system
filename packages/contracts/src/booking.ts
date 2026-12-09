import { z } from 'zod';
import {
  currencySchema,
  emailSchema,
  idSchema,
  instantSchema,
  localDateSchema,
  phoneSchema,
} from './common';
import { formsSummarySchema } from './forms';
import { promoCodeSchema } from './promotions';

export const availabilityQuerySchema = z.object({
  serviceId: idSchema,
  /** The package picked inside the service; its length decides the free times. */
  packageId: idSchema.optional(),
  date: localDateSchema,
  staffId: idSchema.optional(),
  /** The location picked on the booking site. Without one, the main branch is used. */
  branchId: idSchema.optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilityQuerySchema>;

export const slotSchema = z.object({
  staffId: idSchema,
  startsAt: instantSchema,
  endsAt: instantSchema,
});
export type Slot = z.infer<typeof slotSchema>;

export const availabilitySchema = z.object({
  date: localDateSchema,
  timezone: z.string(),
  slots: z.array(slotSchema),
});
export type Availability = z.infer<typeof availabilitySchema>;

export const availabilityDaysQuerySchema = availabilityQuerySchema.omit({ date: true });
export type AvailabilityDaysQuery = z.infer<typeof availabilityDaysQuerySchema>;

/** Free start times per day across the booking window, plus the first free time. */
export const availabilityDaysSchema = z.object({
  timezone: z.string(),
  lastBookableDay: localDateSchema,
  days: z.array(z.object({ date: localDateSchema, free: z.number().int().min(0) })),
  nextFree: z
    .object({ date: localDateSchema, startsAt: instantSchema, staffId: idSchema })
    .nullable(),
});
export type AvailabilityDays = z.infer<typeof availabilityDaysSchema>;

/** How long a client may keep a slot while they fill in details and pay. */
export const HOLD_MINUTES = 10;

export const createHoldInputSchema = z.object({
  serviceId: idSchema,
  packageId: idSchema.optional(),
  staffId: idSchema,
  startsAt: instantSchema,
});
export type CreateHoldInput = z.infer<typeof createHoldInputSchema>;

export const holdSchema = z.object({
  holdId: idSchema,
  staffId: idSchema,
  startsAt: instantSchema,
  endsAt: instantSchema,
  expiresAt: instantSchema,
});
export type Hold = z.infer<typeof holdSchema>;

export const paymentMethodSchema = z.enum(['pay_at_clinic', 'card', 'bank_transfer']);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const clientDetailsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  phone: phoneSchema,
  marketingConsent: z.boolean().default(false),
});
export type ClientDetails = z.infer<typeof clientDetailsSchema>;

export const createBookingInputSchema = z.object({
  holdId: idSchema,
  /** The staff member the hold was placed with; tells the server which calendar holds it. */
  staffId: idSchema,
  client: clientDetailsSchema,
  notes: z.string().trim().max(500).nullable().default(null),
  paymentMethod: paymentMethodSchema.default('pay_at_clinic'),
  /** A promo code the client typed; checked again on the server. */
  promoCode: promoCodeSchema.nullable().default(null),
  /** Required when the service has packages; must match the length that was held. */
  packageId: idSchema.nullable().default(null),
});
export type CreateBookingInput = z.infer<typeof createBookingInputSchema>;

export const appointmentStatusSchema = z.enum([
  'pending_payment',
  'confirmed',
  'checked_in',
  'completed',
  'cancelled',
  'no_show',
]);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

/** Which status changes staff are allowed to make. Anything not listed is refused. */
export const allowedStatusChanges: Record<AppointmentStatus, readonly AppointmentStatus[]> = {
  pending_payment: ['confirmed', 'cancelled'],
  confirmed: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed'],
  completed: [],
  cancelled: [],
  no_show: [],
};

export const appointmentSchema = z.object({
  id: idSchema,
  status: appointmentStatusSchema,
  startsAt: instantSchema,
  endsAt: instantSchema,
  service: z.object({ id: idSchema, name: z.string(), packageName: z.string().nullable() }),
  staff: z.object({ id: idSchema, displayName: z.string() }),
  client: z.object({ id: idSchema, name: z.string(), phone: z.string(), email: z.string() }),
  /** Where the visit happens. */
  branch: z.object({ id: idSchema, name: z.string() }).nullable().default(null),
  priceMinor: z.number().int(),
  currency: currencySchema,
  paymentMethod: paymentMethodSchema,
  discountMinor: z.number().int(),
  promoCode: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: instantSchema,
});
export type Appointment = z.infer<typeof appointmentSchema>;

export const listAppointmentsQuerySchema = z.object({
  from: instantSchema,
  to: instantSchema,
  staffId: idSchema.optional(),
});
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;

export const updateAppointmentStatusInputSchema = z.object({
  status: appointmentStatusSchema,
});
export type UpdateAppointmentStatusInput = z.infer<typeof updateAppointmentStatusInputSchema>;

/** Reception booking a phone call or walk-in straight from the dashboard. */
export const createAppointmentInputSchema = z.object({
  serviceId: idSchema,
  packageId: idSchema.nullable().default(null),
  staffId: idSchema,
  startsAt: instantSchema,
  client: clientDetailsSchema,
  notes: z.string().trim().max(500).nullable().default(null),
  /** Lets staff book before opening or after closing, but never on top of another booking. */
  allowOutsideHours: z.boolean().default(false),
});
export type CreateAppointmentInput = z.infer<typeof createAppointmentInputSchema>;

export const clientSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  marketingConsent: z.boolean(),
  createdAt: instantSchema,
});
export type Client = z.infer<typeof clientSchema>;

/** A row in the client list: the client plus how they have been with you. */
export const clientListItemSchema = clientSchema.extend({
  /** Visits that took place (checked in or done). */
  visits: z.number().int(),
  spentMinor: z.number().int(),
  lastVisitAt: instantSchema.nullable(),
  nextVisitAt: instantSchema.nullable(),
  /** Branches this client has booked at. Clients are shared by every branch. */
  branchIds: z.array(idSchema).default([]),
});
export type ClientListItem = z.infer<typeof clientListItemSchema>;

/* -------------------------------------------------------------------------- */
/* Client self-service                                                        */
/* -------------------------------------------------------------------------- */

/** The private key in a "manage my booking" link (an HMAC, base64url). */
export const bookingLinkKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'This link is not valid');

/** What a client sees about their own booking in the Client Portal. */
export const clientBookingSchema = appointmentSchema
  .pick({
    id: true,
    status: true,
    startsAt: true,
    endsAt: true,
    service: true,
    staff: true,
    branch: true,
    priceMinor: true,
    currency: true,
    paymentMethod: true,
  })
  .extend({
    /** Private key for the manage link; keep it like a password. */
    linkKey: bookingLinkKeySchema,
    /** What a promo code took off the price, or 0. */
    discountMinor: z.number().int(),
    /** Set for card bookings: what is due now and whether it has been paid. Null otherwise. */
    payment: z.object({ dueMinor: z.number().int(), paid: z.boolean() }).nullable(),
    /** Whether the client can still cancel or move it themselves. */
    canChange: z.boolean(),
    /** Last moment the client can cancel or move it, from the business's cancellation window. */
    changeableUntil: instantSchema,
    /** Forms the client still has to fill in for this visit, and how many are done. */
    forms: formsSummarySchema.default({ required: 0, done: 0 }),
  });
export type ClientBooking = z.infer<typeof clientBookingSchema>;

export const bookingLinkInputSchema = z.object({ key: bookingLinkKeySchema });
export type BookingLinkInput = z.infer<typeof bookingLinkInputSchema>;

/** A client moves their booking to another time with the same person. */
export const rescheduleBookingInputSchema = bookingLinkInputSchema.extend({
  startsAt: instantSchema,
});
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingInputSchema>;

/** Statuses a client may still cancel or move. */
export const clientChangeableStatuses: readonly AppointmentStatus[] = [
  'pending_payment',
  'confirmed',
];
