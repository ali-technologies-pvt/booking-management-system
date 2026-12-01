import { and, eq, gt, lt, ne } from 'drizzle-orm';
import { priceAtBranch, type Currency, type Service, type WorkingHours } from '@platform/contracts';
import { appointments, type Database } from '@platform/db';
import type { Interval } from '@platform/scheduling';
import { AppError } from '../../lib/errors';
import { findBranchForStaff, serviceBranchMap, type BranchRecord } from './branches.repository';

/**
 * A team member's hours cut to the branch's opening hours. A branch with no opening hours
 * set leaves the team's hours as they are.
 */
export const hoursWithinBranch = (
  staffHours: readonly WorkingHours[],
  branchHours: readonly WorkingHours[],
): WorkingHours[] => {
  if (branchHours.length === 0) return [...staffHours];
  const out: WorkingHours[] = [];
  for (const s of staffHours) {
    for (const b of branchHours) {
      if (b.weekday !== s.weekday) continue;
      const startMin = Math.max(s.startMin, b.startMin);
      const endMin = Math.min(s.endMin, b.endMin);
      if (endMin > startMin) out.push({ weekday: s.weekday, startMin, endMin });
    }
  }
  return out.sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
};

/**
 * The service as sold at one branch: its price (and its packages' prices) in the branch's
 * currency, and only the team members who work there. Null when the branch does not offer it.
 */
export const localizeService = <S extends Service>(
  service: S,
  branch: { id: string; currency: Currency },
  overrides: { branchId: string; offered: boolean; priceMinor: number | null }[] | undefined,
  branchStaffIds: readonly string[] | null,
): S | null => {
  const override = overrides?.find((o) => o.branchId === branch.id);
  const price = priceAtBranch(service.priceMinor, service.currency, {
    currency: branch.currency,
    override,
  });
  if (price === null) return null;
  const staffIds = branchStaffIds
    ? service.staffIds.filter((id) => branchStaffIds.includes(id))
    : service.staffIds;
  return {
    ...service,
    priceMinor: price,
    currency: branch.currency,
    // A fixed deposit is money, so it moves in the same ratio as the price.
    depositValue:
      service.depositType === 'fixed' && service.priceMinor > 0
        ? Math.min(price, Math.round((service.depositValue * price) / service.priceMinor))
        : service.depositValue,
    staffIds,
    packages: service.packages.map((p) => ({
      ...p,
      priceMinor:
        priceAtBranch(
          p.priceMinor,
          service.currency,
          { currency: branch.currency, override },
          service.priceMinor,
        ) ?? p.priceMinor,
    })),
  };
};

/** The branch a booking with this person happens at, and the service as priced there. */
export const serviceAtStaffBranch = async <S extends Service>(
  db: Database,
  tenantId: string,
  tenantCurrency: Currency,
  service: S,
  staffId: string,
): Promise<{ branch: BranchRecord; service: S }> => {
  const branch = await findBranchForStaff(db, tenantId, tenantCurrency, staffId);
  if (!branch.active) {
    throw new AppError('VALIDATION_FAILED', 'This branch is closed for bookings right now.');
  }
  const overrides = (await serviceBranchMap(db, tenantId, [service.id])).get(service.id);
  const local = localizeService(service, branch, overrides, null);
  if (!local) {
    throw new AppError('VALIDATION_FAILED', `${service.name} is not offered at ${branch.name}.`);
  }
  return { branch, service: local };
};

/** Visits at the branch overlapping each interval, for the treatment-room limit. */
const busyAtBranch = async (
  db: Database,
  tenantId: string,
  branchId: string,
  window: Interval,
  excludeAppointmentId?: string,
) => {
  const filters = [
    eq(appointments.tenantId, tenantId),
    eq(appointments.branchId, branchId),
    ne(appointments.status, 'cancelled'),
    lt(appointments.startsAt, window.end),
    gt(appointments.endsAt, window.start),
  ];
  if (excludeAppointmentId) filters.push(ne(appointments.id, excludeAppointmentId));
  return db
    .select({ start: appointments.startsAt, end: appointments.endsAt })
    .from(appointments)
    .where(and(...filters))
    .all();
};

const overlapping = (visits: Interval[], slot: Interval) =>
  visits.filter((v) => v.start < slot.end && v.end > slot.start).length;

/** Drops start times when every treatment room at the branch is already taken. */
export const keepSlotsWithRoom = async <T extends { startsAt: number; endsAt: number }>(
  db: Database,
  tenantId: string,
  branch: Pick<BranchRecord, 'id' | 'rooms'>,
  slots: T[],
): Promise<T[]> => {
  if (!branch.rooms || slots.length === 0) return slots;
  const window = {
    start: Math.min(...slots.map((s) => s.startsAt)),
    end: Math.max(...slots.map((s) => s.endsAt)),
  };
  const visits = await busyAtBranch(db, tenantId, branch.id, window);
  return slots.filter(
    (s) => overlapping(visits, { start: s.startsAt, end: s.endsAt }) < branch.rooms,
  );
};

/** Refuses a time when every treatment room at the branch is taken. */
export const assertRoomFree = async (
  db: Database,
  tenantId: string,
  branch: Pick<BranchRecord, 'id' | 'rooms'>,
  slot: Interval,
  excludeAppointmentId?: string,
) => {
  if (!branch.rooms) return;
  const visits = await busyAtBranch(db, tenantId, branch.id, slot, excludeAppointmentId);
  if (overlapping(visits, slot) >= branch.rooms) {
    throw new AppError('SLOT_TAKEN', 'Every room is booked at this time. Please pick another one.');
  }
};
