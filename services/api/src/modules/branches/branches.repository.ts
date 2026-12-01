import { and, asc, count, desc, eq, inArray, ne } from 'drizzle-orm';
import type {
  Branch,
  BranchInput,
  Currency,
  ServiceBranch,
  WorkingHours,
} from '@platform/contracts';
import { appointments, branches, serviceBranches, staff, type Database } from '@platform/db';
import { newId } from '../../lib/ids';

type BranchRow = typeof branches.$inferSelect;

/** What booking and reports need to know about a branch. */
export interface BranchRecord {
  id: string;
  name: string;
  timezone: string;
  currency: Currency;
  openingHours: WorkingHours[];
  rooms: number;
  taxName: string | null;
  taxRateBps: number;
  pricesIncludeTax: boolean;
  active: boolean;
  isDefault: boolean;
}

const toBranch = (row: BranchRow, tenantCurrency: Currency, staffCount = 0): Branch => ({
  id: row.id,
  name: row.name,
  address: row.address,
  city: row.city,
  region: row.region,
  postalCode: row.postalCode,
  country: row.country ?? 'PK',
  timezone: row.timezone,
  currency: row.currency ?? tenantCurrency,
  phone: row.phone,
  email: row.email,
  mapUrl: row.mapUrl,
  openingHours: Array.isArray(row.openingHours) ? row.openingHours : [],
  rooms: row.rooms,
  active: row.active,
  taxName: row.taxName,
  taxRateBps: row.taxRateBps,
  taxNumber: row.taxNumber,
  pricesIncludeTax: row.pricesIncludeTax,
  compliance: row.compliance,
  whatsappPhoneNumberId: row.whatsappPhoneNumberId,
  smsFrom: row.smsFrom,
  isDefault: row.isDefault,
  sortOrder: row.sortOrder,
  staffCount,
});

export const toBranchRecord = (b: Branch): BranchRecord => ({
  id: b.id,
  name: b.name,
  timezone: b.timezone,
  currency: b.currency,
  openingHours: b.openingHours,
  rooms: b.rooms,
  taxName: b.taxName,
  taxRateBps: b.taxRateBps,
  pricesIncludeTax: b.pricesIncludeTax,
  active: b.active,
  isDefault: b.isDefault,
});

/** Every branch of the business, main branch first, then in the owner's order. */
export const listBranches = async (
  db: Database,
  tenantId: string,
  tenantCurrency: Currency,
  options: { activeOnly?: boolean; ids?: string[] | null } = {},
): Promise<Branch[]> => {
  const filters = [eq(branches.tenantId, tenantId)];
  if (options.activeOnly) filters.push(eq(branches.active, true));
  if (options.ids) {
    if (options.ids.length === 0) return [];
    filters.push(inArray(branches.id, options.ids));
  }
  const [rows, counts] = await Promise.all([
    db
      .select()
      .from(branches)
      .where(and(...filters))
      .orderBy(desc(branches.isDefault), asc(branches.sortOrder), asc(branches.createdAt))
      .all(),
    db
      .select({ branchId: staff.branchId, n: count() })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.active, true)))
      .groupBy(staff.branchId)
      .all(),
  ]);
  const byBranch = new Map(counts.map((r) => [r.branchId, r.n]));
  return rows.map((row) => toBranch(row, tenantCurrency, byBranch.get(row.id) ?? 0));
};

export const findBranch = async (
  db: Database,
  tenantId: string,
  tenantCurrency: Currency,
  branchId: string,
): Promise<Branch | null> => {
  const [branch] = await listBranches(db, tenantId, tenantCurrency, { ids: [branchId] });
  return branch ?? null;
};

/** The branch a team member works at; every booking with them happens there. */
export const findBranchForStaff = async (
  db: Database,
  tenantId: string,
  tenantCurrency: Currency,
  staffId: string,
): Promise<BranchRecord> => {
  const row = await db
    .select({ branch: branches })
    .from(staff)
    .innerJoin(branches, eq(branches.id, staff.branchId))
    .where(and(eq(staff.tenantId, tenantId), eq(staff.id, staffId)))
    .get();
  if (!row) throw new Error(`Staff ${staffId} has no branch`);
  return toBranchRecord(toBranch(row.branch, tenantCurrency));
};

/** Staff ids per branch, for narrowing a team to one location. */
export const staffIdsAtBranch = async (
  db: Database,
  tenantId: string,
  branchId: string,
): Promise<string[]> =>
  (
    await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.branchId, branchId)))
      .all()
  ).map((r) => r.id);

export const createBranch = async (
  db: Database,
  tenantId: string,
  input: BranchInput,
): Promise<string> => {
  const id = newId();
  const last = await db
    .select({ sortOrder: branches.sortOrder })
    .from(branches)
    .where(eq(branches.tenantId, tenantId))
    .orderBy(desc(branches.sortOrder))
    .get();
  await db.insert(branches).values({
    id,
    tenantId,
    ...input,
    isDefault: false,
    sortOrder: (last?.sortOrder ?? 0) + 1,
    updatedAt: Date.now(),
  });
  return id;
};

export const updateBranch = async (
  db: Database,
  tenantId: string,
  branchId: string,
  input: BranchInput,
): Promise<void> => {
  await db
    .update(branches)
    .set({ ...input, updatedAt: Date.now() })
    .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)));
};

/** Makes a branch the main one: the one new team members and old links use. */
export const makeDefaultBranch = async (db: Database, tenantId: string, branchId: string) => {
  await db.batch([
    db
      .update(branches)
      .set({ isDefault: false })
      .where(and(eq(branches.tenantId, tenantId), ne(branches.id, branchId))),
    db
      .update(branches)
      .set({ isDefault: true, active: true, updatedAt: Date.now() })
      .where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId))),
  ]);
};

/** True when the branch has a team or bookings, so it can only be closed, never deleted. */
export const branchInUse = async (db: Database, tenantId: string, branchId: string) => {
  const [members, visits] = await Promise.all([
    db
      .select({ n: count() })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.branchId, branchId)))
      .get(),
    db
      .select({ n: count() })
      .from(appointments)
      .where(and(eq(appointments.tenantId, tenantId), eq(appointments.branchId, branchId)))
      .get(),
  ]);
  return (members?.n ?? 0) > 0 || (visits?.n ?? 0) > 0;
};

export const deleteBranch = async (db: Database, tenantId: string, branchId: string) => {
  await db.delete(branches).where(and(eq(branches.tenantId, tenantId), eq(branches.id, branchId)));
};

/* -------------------------------------------------------------------------- */
/* Prices per branch                                                          */
/* -------------------------------------------------------------------------- */

/** Branch prices for the given services (all of the business's when no ids are passed). */
export const serviceBranchMap = async (
  db: Database,
  tenantId: string,
  serviceIds?: string[],
): Promise<Map<string, ServiceBranch[]>> => {
  const filters = [eq(serviceBranches.tenantId, tenantId)];
  if (serviceIds) {
    if (serviceIds.length === 0) return new Map();
    filters.push(inArray(serviceBranches.serviceId, serviceIds));
  }
  const rows = await db
    .select()
    .from(serviceBranches)
    .where(and(...filters))
    .all();
  const map = new Map<string, ServiceBranch[]>();
  for (const row of rows) {
    const list = map.get(row.serviceId) ?? [];
    list.push({ branchId: row.branchId, offered: row.offered, priceMinor: row.priceMinor });
    map.set(row.serviceId, list);
  }
  return map;
};

/** Replaces a service's branch prices. Rows that change nothing are not kept. */
export const replaceServiceBranches = async (
  db: Database,
  tenantId: string,
  serviceId: string,
  list: ServiceBranch[],
) => {
  const kept = list.filter((b) => !b.offered || b.priceMinor !== null);
  const clear = db
    .delete(serviceBranches)
    .where(and(eq(serviceBranches.tenantId, tenantId), eq(serviceBranches.serviceId, serviceId)));
  if (kept.length === 0) {
    await clear;
    return;
  }
  await db.batch([
    clear,
    db.insert(serviceBranches).values(kept.map((b) => ({ tenantId, serviceId, ...b }))),
  ]);
};
