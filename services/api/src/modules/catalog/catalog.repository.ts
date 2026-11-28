import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Currency, Service, ServiceInput } from '@platform/contracts';
import { serviceStaff, services, staff, type Database } from '@platform/db';
import { AppError } from '../../lib/errors';

type ServiceRow = typeof services.$inferSelect;

const toService = (row: ServiceRow, staffIds: string[]): Service => ({
  id: row.id,
  name: row.name,
  description: row.description,
  category: row.category,
  durationMin: row.durationMin,
  bufferBeforeMin: row.bufferBeforeMin,
  bufferAfterMin: row.bufferAfterMin,
  priceMinor: row.priceMinor,
  currency: row.currency,
  depositType: row.depositType,
  depositValue: row.depositValue,
  active: row.active,
  staffIds,
});

const staffIdsByService = async (db: Database, tenantId: string, serviceIds: string[]) => {
  const map = new Map<string, string[]>();
  if (serviceIds.length === 0) return map;
  const links = await db
    .select({ serviceId: serviceStaff.serviceId, staffId: serviceStaff.staffId })
    .from(serviceStaff)
    .where(and(eq(serviceStaff.tenantId, tenantId), inArray(serviceStaff.serviceId, serviceIds)))
    .all();
  for (const link of links) {
    map.set(link.serviceId, [...(map.get(link.serviceId) ?? []), link.staffId]);
  }
  return map;
};

export const listServices = async (
  db: Database,
  tenantId: string,
  options: { activeOnly: boolean },
): Promise<Service[]> => {
  const where = options.activeOnly
    ? and(eq(services.tenantId, tenantId), eq(services.active, true))
    : eq(services.tenantId, tenantId);
  const rows = await db
    .select()
    .from(services)
    .where(where)
    .orderBy(asc(services.category), asc(services.name))
    .all();
  const staffMap = await staffIdsByService(
    db,
    tenantId,
    rows.map((r) => r.id),
  );
  return rows.map((row) => toService(row, staffMap.get(row.id) ?? []));
};

export const findService = async (
  db: Database,
  tenantId: string,
  serviceId: string,
): Promise<Service | null> => {
  const row = await db
    .select()
    .from(services)
    .where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId)))
    .get();
  if (!row) return null;
  const staffMap = await staffIdsByService(db, tenantId, [row.id]);
  return toService(row, staffMap.get(row.id) ?? []);
};

/** Every staff id must belong to this tenant; otherwise one business could link another's staff. */
const assertStaffBelongToTenant = async (db: Database, tenantId: string, staffIds: string[]) => {
  if (staffIds.length === 0) return;
  const found = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.tenantId, tenantId), inArray(staff.id, staffIds)))
    .all();
  if (found.length !== new Set(staffIds).size) {
    throw new AppError('VALIDATION_FAILED', 'Some selected staff members do not exist', {
      fields: [{ path: 'staffIds', message: 'Unknown staff member' }],
    });
  }
};

export const saveService = async (
  db: Database,
  tenantId: string,
  serviceId: string,
  input: ServiceInput,
  currency: Currency,
  mode: 'create' | 'update',
): Promise<void> => {
  const staffIds = [...new Set(input.staffIds)];
  await assertStaffBelongToTenant(db, tenantId, staffIds);

  const values = {
    name: input.name,
    description: input.description,
    category: input.category,
    durationMin: input.durationMin,
    bufferBeforeMin: input.bufferBeforeMin,
    bufferAfterMin: input.bufferAfterMin,
    priceMinor: input.priceMinor,
    currency,
    depositType: input.depositType,
    depositValue: input.depositValue,
    active: input.active,
  };

  const write =
    mode === 'create'
      ? db.insert(services).values({ id: serviceId, tenantId, ...values })
      : db
          .update(services)
          .set({ ...values, updatedAt: Date.now() })
          .where(and(eq(services.tenantId, tenantId), eq(services.id, serviceId)));

  const clearLinks = db
    .delete(serviceStaff)
    .where(and(eq(serviceStaff.tenantId, tenantId), eq(serviceStaff.serviceId, serviceId)));

  if (staffIds.length === 0) {
    await db.batch([write, clearLinks]);
    return;
  }
  const addLinks = db
    .insert(serviceStaff)
    .values(staffIds.map((staffId) => ({ tenantId, serviceId, staffId })));
  await db.batch([write, clearLinks, addLinks]);
};
