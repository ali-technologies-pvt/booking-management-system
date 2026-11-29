import { and, asc, eq, inArray, isNull, notInArray } from 'drizzle-orm';
import type { Currency, Media, Service, ServiceInput, ServicePackage } from '@platform/contracts';
import {
  mediaAssets,
  servicePackages,
  serviceStaff,
  services,
  staff,
  type Database,
} from '@platform/db';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';

export const mediaPath = (key: string) => `/v1/media/${key}`;

type MediaRow = Pick<typeof mediaAssets.$inferSelect, 'id' | 'key' | 'alt'>;
export const toMedia = (row: MediaRow): Media => ({
  id: row.id,
  path: mediaPath(row.key),
  alt: row.alt,
});

/** Photos in display order; `serviceId` null gives the business's own cover and gallery. */
export const listMedia = async (db: Database, tenantId: string, serviceIds: string[] | null) => {
  const rows = await db
    .select({
      id: mediaAssets.id,
      key: mediaAssets.key,
      alt: mediaAssets.alt,
      serviceId: mediaAssets.serviceId,
    })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.tenantId, tenantId),
        serviceIds === null
          ? isNull(mediaAssets.serviceId)
          : serviceIds.length
            ? inArray(mediaAssets.serviceId, serviceIds)
            : isNull(mediaAssets.id),
      ),
    )
    .orderBy(asc(mediaAssets.sortOrder), asc(mediaAssets.createdAt))
    .all();
  return rows;
};

type ServiceRow = typeof services.$inferSelect;

const toService = (
  row: ServiceRow,
  staffIds: string[],
  packages: ServicePackage[] = [],
  images: Media[] = [],
): Service => ({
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
  packages,
  images,
});

const extrasByService = async (db: Database, tenantId: string, serviceIds: string[]) => {
  if (serviceIds.length === 0) return { packages: new Map(), images: new Map() };
  const [packageRows, imageRows] = await Promise.all([
    db
      .select()
      .from(servicePackages)
      .where(
        and(eq(servicePackages.tenantId, tenantId), inArray(servicePackages.serviceId, serviceIds)),
      )
      .orderBy(asc(servicePackages.sortOrder))
      .all(),
    listMedia(db, tenantId, serviceIds),
  ]);
  const packages = new Map<string, ServicePackage[]>();
  for (const row of packageRows) {
    packages.set(row.serviceId, [
      ...(packages.get(row.serviceId) ?? []),
      {
        id: row.id,
        name: row.name,
        description: row.description,
        priceMinor: row.priceMinor,
        durationMin: row.durationMin,
        active: row.active,
      },
    ]);
  }
  const images = new Map<string, Media[]>();
  for (const row of imageRows) {
    if (!row.serviceId) continue;
    images.set(row.serviceId, [...(images.get(row.serviceId) ?? []), toMedia(row)]);
  }
  return { packages, images } as {
    packages: Map<string, ServicePackage[]>;
    images: Map<string, Media[]>;
  };
};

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
  const ids = rows.map((r) => r.id);
  const [staffMap, extras] = await Promise.all([
    staffIdsByService(db, tenantId, ids),
    extrasByService(db, tenantId, ids),
  ]);
  return rows.map((row) =>
    toService(
      row,
      staffMap.get(row.id) ?? [],
      extras.packages.get(row.id) ?? [],
      extras.images.get(row.id) ?? [],
    ),
  );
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
  const [staffMap, extras] = await Promise.all([
    staffIdsByService(db, tenantId, [row.id]),
    extrasByService(db, tenantId, [row.id]),
  ]);
  return toService(
    row,
    staffMap.get(row.id) ?? [],
    extras.packages.get(row.id) ?? [],
    extras.images.get(row.id) ?? [],
  );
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
  const addLinks = staffIds.length
    ? [
        db
          .insert(serviceStaff)
          .values(staffIds.map((staffId) => ({ tenantId, serviceId, staffId }))),
      ]
    : [];

  // Packages keep their ids when edited, so bookings made with them still point at them.
  const existing =
    mode === 'update'
      ? await db
          .select({ id: servicePackages.id })
          .from(servicePackages)
          .where(
            and(eq(servicePackages.tenantId, tenantId), eq(servicePackages.serviceId, serviceId)),
          )
          .all()
      : [];
  const known = new Set(existing.map((p) => p.id));
  const rows = input.packages.map((p, index) => ({
    id: p.id && known.has(p.id) ? p.id : newId(),
    tenantId,
    serviceId,
    name: p.name,
    description: p.description,
    priceMinor: p.priceMinor,
    durationMin: p.durationMin,
    active: p.active,
    sortOrder: index,
  }));
  const keep = rows.map((r) => r.id);
  const removePackages = db
    .delete(servicePackages)
    .where(
      and(
        eq(servicePackages.tenantId, tenantId),
        eq(servicePackages.serviceId, serviceId),
        ...(keep.length ? [notInArray(servicePackages.id, keep)] : []),
      ),
    );
  const upserts = rows.map((row) =>
    known.has(row.id)
      ? db
          .update(servicePackages)
          .set({
            name: row.name,
            description: row.description,
            priceMinor: row.priceMinor,
            durationMin: row.durationMin,
            active: row.active,
            sortOrder: row.sortOrder,
          })
          .where(eq(servicePackages.id, row.id))
      : db.insert(servicePackages).values(row),
  );

  await db.batch([write, clearLinks, ...addLinks, removePackages, ...upserts]);
};
