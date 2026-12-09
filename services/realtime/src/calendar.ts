import { DurableObject } from 'cloudflare:workers';
import { and, eq, gt, lt, ne } from 'drizzle-orm';
import { appointmentEvents, appointments, createDb, staffTimeOff } from '@platform/db';
import { blockedInterval, isSlotBookable, MINUTE_MS, type Interval } from '@platform/scheduling';
import type {
  AppointmentFields,
  BookResult,
  ConfirmResult,
  HoldResult,
  LiveEvent,
  MoveResult,
  RealtimeEnv,
  SlotRefusal,
  SlotRequest,
  StoredHold,
} from './types';

const HOLD_KEY = 'hold:';

/**
 * One CalendarDO exists per staff member (`<tenantId>:<staffId>`).
 *
 * Cloudflare runs a single instance of each Durable Object worldwide, and every method below
 * runs through `serialize`, so two clients asking for the same 3:00 PM slot are handled one
 * after the other. The second one always gets SLOT_TAKEN: double booking cannot happen.
 *
 * D1 stays the source of truth for appointments. This object only adds short-lived holds
 * (kept in its own storage) and is the single writer of new appointments for its calendar.
 */
export class CalendarDO extends DurableObject<RealtimeEnv> {
  private queueTail: Promise<unknown> = Promise.resolve();

  /** Places a 10-minute hold so the client can enter details and pay without losing the slot. */
  async placeHold(request: SlotRequest, holdId: string, holdMinutes: number): Promise<HoldResult> {
    return this.serialize(async () => {
      const refusal = await this.checkSlot(request);
      if (refusal) return { ok: false, reason: refusal };

      const timing = request.rules.service;
      const blocked = blockedInterval(
        request.startsAt,
        timing.durationMin,
        timing.bufferBeforeMin,
        timing.bufferAfterMin,
      );
      const hold: StoredHold = {
        holdId,
        tenantId: request.tenantId,
        staffId: request.staffId,
        serviceId: request.serviceId,
        startsAt: request.startsAt,
        endsAt: request.startsAt + timing.durationMin * MINUTE_MS,
        blockedStart: blocked.start,
        blockedEnd: blocked.end,
        expiresAt: Date.now() + holdMinutes * MINUTE_MS,
      };
      await this.ctx.storage.put(HOLD_KEY + holdId, hold);
      await this.scheduleCleanup();
      await this.publish(hold.tenantId, {
        type: 'slot.held',
        staffId: hold.staffId,
        startsAt: hold.startsAt,
        endsAt: hold.endsAt,
      });
      return { ok: true, hold };
    });
  }

  /** Time ranges currently held by clients who are still checking out. Used for availability. */
  async activeHolds(): Promise<{ start: number; end: number }[]> {
    const now = Date.now();
    return (await this.listHolds())
      .filter((h) => h.expiresAt > now)
      .map((h) => ({ start: h.blockedStart, end: h.blockedEnd }));
  }

  /** Reads a hold without changing it. Returns null when it never existed or has expired. */
  async getHold(holdId: string): Promise<StoredHold | null> {
    const hold = await this.ctx.storage.get<StoredHold>(HOLD_KEY + holdId);
    return hold && hold.expiresAt > Date.now() ? hold : null;
  }

  /**
   * Turns a hold into a real appointment. Safe to call twice with the same hold:
   * the second call returns the appointment the first one created.
   */
  async confirmHold(holdId: string, fields: AppointmentFields): Promise<ConfirmResult> {
    return this.serialize(async () => {
      const hold = await this.ctx.storage.get<StoredHold>(HOLD_KEY + holdId);

      if (!hold) {
        const existing = await createDb(this.env.DB)
          .select({ id: appointments.id })
          .from(appointments)
          .where(eq(appointments.holdId, holdId))
          .get();
        return existing
          ? { ok: true, appointmentId: existing.id, created: false }
          : { ok: false, reason: 'HOLD_NOT_FOUND' };
      }
      if (hold.serviceId !== fields.serviceId) return { ok: false, reason: 'HOLD_NOT_FOUND' };
      if (hold.expiresAt <= Date.now()) {
        await this.ctx.storage.delete(HOLD_KEY + holdId);
        return { ok: false, reason: 'HOLD_EXPIRED' };
      }

      await this.insertAppointment(hold.tenantId, hold.staffId, hold, fields, holdId);
      await this.ctx.storage.delete(HOLD_KEY + holdId);
      await this.publish(hold.tenantId, {
        type: 'appointment.created',
        staffId: hold.staffId,
        appointmentId: fields.id,
        startsAt: hold.startsAt,
      });
      return { ok: true, appointmentId: fields.id, created: true };
    });
  }

  /** Releases a hold early, e.g. when the client goes back and picks another time. */
  async releaseHold(holdId: string): Promise<void> {
    return this.serialize(async () => {
      const hold = await this.ctx.storage.get<StoredHold>(HOLD_KEY + holdId);
      if (!hold) return;
      await this.ctx.storage.delete(HOLD_KEY + holdId);
      await this.publish(hold.tenantId, {
        type: 'slot.released',
        staffId: hold.staffId,
        startsAt: hold.startsAt,
        endsAt: hold.endsAt,
      });
    });
  }

  /**
   * Books straight away without a hold. Used by reception for phone and walk-in bookings.
   * `allowOutsideHours` lets staff squeeze someone in before opening, but never on top of
   * another booking.
   */
  async bookDirect(
    request: SlotRequest,
    fields: AppointmentFields,
    allowOutsideHours: boolean,
  ): Promise<BookResult> {
    return this.serialize(async () => {
      const refusal = await this.checkSlot(request, { allowOutsideHours });
      if (refusal) return { ok: false, reason: refusal };

      const timing = request.rules.service;
      const blocked = blockedInterval(
        request.startsAt,
        timing.durationMin,
        timing.bufferBeforeMin,
        timing.bufferAfterMin,
      );
      const times = {
        startsAt: request.startsAt,
        endsAt: request.startsAt + timing.durationMin * MINUTE_MS,
        blockedStart: blocked.start,
        blockedEnd: blocked.end,
      };
      await this.insertAppointment(request.tenantId, request.staffId, times, fields, null);
      await this.publish(request.tenantId, {
        type: 'appointment.created',
        staffId: request.staffId,
        appointmentId: fields.id,
        startsAt: request.startsAt,
      });
      return { ok: true, appointmentId: fields.id };
    });
  }

  /** Called by the runtime when the earliest hold expires. Frees those slots for everyone. */
  override async alarm(): Promise<void> {
    await this.serialize(async () => {
      const now = Date.now();
      for (const hold of await this.listHolds()) {
        if (hold.expiresAt > now) continue;
        await this.ctx.storage.delete(HOLD_KEY + hold.holdId);
        await this.publish(hold.tenantId, {
          type: 'slot.released',
          staffId: hold.staffId,
          startsAt: hold.startsAt,
          endsAt: hold.endsAt,
        });
      }
      await this.scheduleCleanup();
    });
  }

  /**
   * Moves an existing booking to a new start time with the same staff member. Runs in the same
   * queue as new bookings, so the new time is checked and taken in one step. The booking's own
   * current time does not count as busy, so it can move by a few minutes.
   */
  async moveAppointment(
    request: SlotRequest,
    appointmentId: string,
    actorUserId: string | null,
  ): Promise<MoveResult> {
    return this.serialize(async () => {
      const db = createDb(this.env.DB);
      const current = await db
        .select({
          startsAt: appointments.startsAt,
          staffId: appointments.staffId,
          status: appointments.status,
        })
        .from(appointments)
        .where(and(eq(appointments.tenantId, request.tenantId), eq(appointments.id, appointmentId)))
        .get();
      if (!current || current.staffId !== request.staffId)
        return { ok: false, reason: 'NOT_FOUND' };
      if (current.status === 'cancelled') return { ok: false, reason: 'NOT_FOUND' };

      const refusal = await this.checkSlot(request, { ignoreAppointmentId: appointmentId });
      if (refusal) return { ok: false, reason: refusal };

      const timing = request.rules.service;
      const blocked = blockedInterval(
        request.startsAt,
        timing.durationMin,
        timing.bufferBeforeMin,
        timing.bufferAfterMin,
      );
      const now = Date.now();
      await db.batch([
        db
          .update(appointments)
          .set({
            startsAt: request.startsAt,
            endsAt: request.startsAt + timing.durationMin * MINUTE_MS,
            blockedStart: blocked.start,
            blockedEnd: blocked.end,
            updatedAt: now,
          })
          .where(
            and(eq(appointments.tenantId, request.tenantId), eq(appointments.id, appointmentId)),
          ),
        db.insert(appointmentEvents).values({
          id: `${appointmentId}:moved:${now}`,
          tenantId: request.tenantId,
          appointmentId,
          type: 'rescheduled',
          actorUserId,
          data: { from: current.startsAt, to: request.startsAt },
        }),
      ]);
      await this.publish(request.tenantId, {
        type: 'appointment.updated',
        staffId: request.staffId,
        appointmentId,
      });
      return { ok: true };
    });
  }

  // ---------------------------------------------------------------------------

  /** Runs tasks one at a time, in arrival order, even when they await D1. */
  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queueTail.then(task, task);
    this.queueTail = run.catch(() => undefined);
    return run;
  }

  private async checkSlot(
    request: SlotRequest,
    options: { allowOutsideHours?: boolean; ignoreAppointmentId?: string } = {},
  ): Promise<SlotRefusal | null> {
    const { rules } = request;
    const base = {
      date: rules.date,
      timeZone: rules.timeZone,
      service: rules.service,
      nowMs: Date.now(),
      minNoticeMin: rules.minNoticeMin,
      startsAt: request.startsAt,
    };

    if (!options.allowOutsideHours) {
      const fitsHours = isSlotBookable({
        ...base,
        staff: { staffId: request.staffId, weeklyHours: rules.weeklyHours, busy: [] },
      });
      if (!fitsHours) return 'SLOT_OUTSIDE_HOURS';
    }

    const blocked = blockedInterval(
      request.startsAt,
      rules.service.durationMin,
      rules.service.bufferBeforeMin,
      rules.service.bufferAfterMin,
    );
    const busy = await this.loadBusy(
      request.tenantId,
      request.staffId,
      blocked,
      options.ignoreAppointmentId,
    );
    const free = !busy.some((b) => b.start < blocked.end && blocked.start < b.end);
    return free ? null : 'SLOT_TAKEN';
  }

  /** Everything that blocks this staff member around the requested time. */
  private async loadBusy(
    tenantId: string,
    staffId: string,
    around: Interval,
    ignoreAppointmentId?: string,
  ): Promise<Interval[]> {
    const db = createDb(this.env.DB);
    const [booked, timeOff] = await Promise.all([
      db
        .select({ start: appointments.blockedStart, end: appointments.blockedEnd })
        .from(appointments)
        .where(
          and(
            eq(appointments.tenantId, tenantId),
            eq(appointments.staffId, staffId),
            ne(appointments.status, 'cancelled'),
            ignoreAppointmentId ? ne(appointments.id, ignoreAppointmentId) : undefined,
            lt(appointments.blockedStart, around.end),
            gt(appointments.blockedEnd, around.start),
          ),
        )
        .all(),
      db
        .select({ start: staffTimeOff.startsAt, end: staffTimeOff.endsAt })
        .from(staffTimeOff)
        .where(
          and(
            eq(staffTimeOff.tenantId, tenantId),
            eq(staffTimeOff.staffId, staffId),
            lt(staffTimeOff.startsAt, around.end),
            gt(staffTimeOff.endsAt, around.start),
          ),
        )
        .all(),
    ]);

    const now = Date.now();
    const held = (await this.listHolds())
      .filter((h) => h.expiresAt > now)
      .map((h) => ({ start: h.blockedStart, end: h.blockedEnd }));

    return [...booked, ...timeOff, ...held];
  }

  private async insertAppointment(
    tenantId: string,
    staffId: string,
    times: { startsAt: number; endsAt: number; blockedStart: number; blockedEnd: number },
    fields: AppointmentFields,
    holdId: string | null,
  ): Promise<void> {
    const db = createDb(this.env.DB);
    await db.batch([
      db.insert(appointments).values({
        id: fields.id,
        tenantId,
        branchId: fields.branchId,
        clientId: fields.clientId,
        staffId,
        serviceId: fields.serviceId,
        holdId,
        startsAt: times.startsAt,
        endsAt: times.endsAt,
        blockedStart: times.blockedStart,
        blockedEnd: times.blockedEnd,
        status: fields.status,
        source: fields.source,
        priceMinor: fields.priceMinor,
        currency: fields.currency,
        paymentMethod: fields.paymentMethod,
        discountMinor: fields.discountMinor ?? 0,
        promoCode: fields.promoCode ?? null,
        packageId: fields.packageId ?? null,
        packageName: fields.packageName ?? null,
        notes: fields.notes,
      }),
      db.insert(appointmentEvents).values({
        id: `${fields.id}:created`,
        tenantId,
        appointmentId: fields.id,
        type: 'created',
        actorUserId: fields.actorUserId,
        data: { status: fields.status, source: fields.source },
      }),
    ]);
  }

  private async listHolds(): Promise<StoredHold[]> {
    const map = await this.ctx.storage.list<StoredHold>({ prefix: HOLD_KEY });
    return [...map.values()];
  }

  private async scheduleCleanup(): Promise<void> {
    const holds = await this.listHolds();
    if (holds.length === 0) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const next = Math.min(...holds.map((h) => h.expiresAt));
    await this.ctx.storage.setAlarm(next);
  }

  /** Live updates are best-effort: a failed broadcast must never fail a booking. */
  private async publish(tenantId: string, event: LiveEvent): Promise<void> {
    try {
      await this.env.EVENTS.get(this.env.EVENTS.idFromName(tenantId)).broadcast(event);
    } catch (error) {
      console.error('live update failed', { tenantId, type: event.type, error: String(error) });
    }
  }
}
