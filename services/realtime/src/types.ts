import type { WeeklyHours, ServiceTiming } from '@platform/scheduling';
import type { TenantEventsDO } from './tenant-events';

/** Bindings the Durable Objects need. The API worker provides all of them. */
export interface RealtimeEnv {
  DB: D1Database;
  EVENTS: DurableObjectNamespace<TenantEventsDO>;
}

/** Rules a start time must meet, worked out by the API from the service and staff data. */
export interface BookingRules {
  /** Calendar date of the start time in the branch timezone. */
  date: string;
  timeZone: string;
  weeklyHours: WeeklyHours[];
  service: ServiceTiming;
  minNoticeMin: number;
}

export interface SlotRequest {
  tenantId: string;
  staffId: string;
  serviceId: string;
  startsAt: number;
  rules: BookingRules;
}

export interface StoredHold {
  holdId: string;
  tenantId: string;
  staffId: string;
  serviceId: string;
  startsAt: number;
  endsAt: number;
  blockedStart: number;
  blockedEnd: number;
  expiresAt: number;
}

/** Fields of a new appointment that are not about time; the calendar fills in the time itself. */
export interface AppointmentFields {
  id: string;
  branchId: string;
  clientId: string;
  serviceId: string;
  status: 'pending_payment' | 'confirmed';
  source: 'online' | 'dashboard';
  priceMinor: number;
  currency: 'USD' | 'GBP' | 'PKR';
  paymentMethod: 'pay_at_clinic' | 'card' | 'bank_transfer';
  /** What a promo code took off; `priceMinor` is already the discounted amount. */
  discountMinor?: number;
  promoCode?: string | null;
  packageId?: string | null;
  packageName?: string | null;
  notes: string | null;
  actorUserId: string | null;
}

export type SlotRefusal = 'SLOT_TAKEN' | 'SLOT_OUTSIDE_HOURS';

export type HoldResult = { ok: true; hold: StoredHold } | { ok: false; reason: SlotRefusal };

export type ConfirmResult =
  | { ok: true; appointmentId: string; created: boolean }
  | { ok: false; reason: 'HOLD_NOT_FOUND' | 'HOLD_EXPIRED' };

export type MoveResult = { ok: true } | { ok: false; reason: SlotRefusal | 'NOT_FOUND' };

export type BookResult = { ok: true; appointmentId: string } | { ok: false; reason: SlotRefusal };

/** Messages pushed to dashboards and booking pages. */
export type LiveEvent =
  | { type: 'slot.held'; staffId: string; startsAt: number; endsAt: number }
  | { type: 'slot.released'; staffId: string; startsAt: number; endsAt: number }
  | { type: 'appointment.created'; staffId: string; appointmentId: string; startsAt: number }
  | { type: 'appointment.updated'; staffId: string; appointmentId: string }
  /** Working hours, time off or a service changed, so free times may differ. */
  | { type: 'schedule.changed'; staffId: string | null };
