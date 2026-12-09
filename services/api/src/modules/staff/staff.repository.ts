import { and, asc, eq, gt, inArray, lt } from 'drizzle-orm';
import {
  defaultWorkingHours,
  type Staff,
  type StaffInput,
  type TimeOffInput,
  type WorkingHours,
} from '@platform/contracts';
import { staff, staffHours, staffTimeOff, type Database } from '@platform/db';
import { newId } from '../../lib/ids';

type StaffRow = typeof staff.$inferSelect;

const toStaff = (row: StaffRow, hours: WorkingHours[]): Staff => ({
  id: row.id,
  displayName: row.displayName,
  title: row.title,
  bio: row.bio,
  photo: row.photoPath,
  active: row.active,
  workingHours: hours,
  branchId: row.branchId,
});

export const hoursByStaff = async (db: Database, tenantId: string, staffIds: string[]) => {
  const map = new Map<string, WorkingHours[]>();
  if (staffIds.length === 0) return map;
  const rows = await db
    .select()
    .from(staffHours)
    .where(and(eq(staffHours.tenantId, tenantId), inArray(staffHours.staffId, staffIds)))
    .orderBy(asc(staffHours.weekday), asc(staffHours.startMin))
    .all();
  for (const row of rows) {
    const hours = { weekday: row.weekday, startMin: row.startMin, endMin: row.endMin };
    map.set(row.staffId, [...(map.get(row.staffId) ?? []), hours]);
  }
  return map;
};

export const listStaff = async (
  db: Database,
  tenantId: string,
  options: { activeOnly: boolean; ids?: string[]; branchIds?: string[] | null },
): Promise<Staff[]> => {
  const filters = [eq(staff.tenantId, tenantId)];
  if (options.activeOnly) filters.push(eq(staff.active, true));
  if (options.branchIds) {
    if (options.branchIds.length === 0) return [];
    filters.push(inArray(staff.branchId, options.branchIds));
  }
  if (options.ids) {
    if (options.ids.length === 0) return [];
    filters.push(inArray(staff.id, options.ids));
  }
  const rows = await db
    .select()
    .from(staff)
    .where(and(...filters))
    .orderBy(asc(staff.displayName))
    .all();
  const hours = await hoursByStaff(
    db,
    tenantId,
    rows.map((r) => r.id),
  );
  return rows.map((row) => toStaff(row, hours.get(row.id) ?? []));
};

export const findStaff = async (
  db: Database,
  tenantId: string,
  staffId: string,
): Promise<Staff | null> => {
  const [member] = await listStaff(db, tenantId, { activeOnly: false, ids: [staffId] });
  return member ?? null;
};

export const createStaff = async (
  db: Database,
  tenantId: string,
  branchId: string,
  input: StaffInput,
): Promise<string> => {
  const id = newId();
  const { branchId: _picked, ...fields } = input;
  await db.batch([
    db.insert(staff).values({ id, tenantId, branchId, ...fields }),
    db
      .insert(staffHours)
      .values(defaultWorkingHours.map((h) => ({ id: newId(), tenantId, staffId: id, ...h }))),
  ]);
  return id;
};

export const updateStaff = async (
  db: Database,
  tenantId: string,
  staffId: string,
  input: StaffInput,
) => {
  // No branch in the request keeps the person where they are.
  const { branchId, ...fields } = input;
  await db
    .update(staff)
    .set(branchId ? { ...fields, branchId } : fields)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.id, staffId)));
};

/** Replaces the whole weekly pattern in one batch, so the calendar never sees half an update. */
export const replaceWorkingHours = async (
  db: Database,
  tenantId: string,
  staffId: string,
  hours: WorkingHours[],
) => {
  const clear = db
    .delete(staffHours)
    .where(and(eq(staffHours.tenantId, tenantId), eq(staffHours.staffId, staffId)));
  if (hours.length === 0) {
    await clear;
    return;
  }
  const insert = db
    .insert(staffHours)
    .values(hours.map((h) => ({ id: newId(), tenantId, staffId, ...h })));
  await db.batch([clear, insert]);
};

export const addTimeOff = async (
  db: Database,
  tenantId: string,
  staffId: string,
  input: TimeOffInput,
) => {
  const id = newId();
  await db.insert(staffTimeOff).values({
    id,
    tenantId,
    staffId,
    startsAt: Date.parse(input.startsAt),
    endsAt: Date.parse(input.endsAt),
    reason: input.reason,
  });
  return id;
};

export const listTimeOff = async (
  db: Database,
  tenantId: string,
  staffIds: string[],
  window: { start: number; end: number },
) => {
  if (staffIds.length === 0) return [];
  return db
    .select({
      staffId: staffTimeOff.staffId,
      start: staffTimeOff.startsAt,
      end: staffTimeOff.endsAt,
    })
    .from(staffTimeOff)
    .where(
      and(
        eq(staffTimeOff.tenantId, tenantId),
        inArray(staffTimeOff.staffId, staffIds),
        lt(staffTimeOff.startsAt, window.end),
        gt(staffTimeOff.endsAt, window.start),
      ),
    )
    .all();
};
