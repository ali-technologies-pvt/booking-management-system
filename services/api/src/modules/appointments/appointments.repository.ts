import { and, asc, desc, eq, gte, inArray, lt } from 'drizzle-orm';
import type { Appointment, AppointmentStatus } from '@platform/contracts';
import {
  appointmentEvents,
  appointments,
  branches,
  clients,
  services,
  staff,
  type Database,
} from '@platform/db';
import { newId } from '../../lib/ids';

const appointmentColumns = {
  id: appointments.id,
  status: appointments.status,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  staffId: appointments.staffId,
  priceMinor: appointments.priceMinor,
  currency: appointments.currency,
  paymentMethod: appointments.paymentMethod,
  discountMinor: appointments.discountMinor,
  promoCode: appointments.promoCode,
  notes: appointments.notes,
  createdAt: appointments.createdAt,
  serviceId: services.id,
  serviceName: services.name,
  packageName: appointments.packageName,
  staffName: staff.displayName,
  clientId: clients.id,
  clientName: clients.name,
  clientPhone: clients.phone,
  clientEmail: clients.email,
  branchId: appointments.branchId,
  branchName: branches.name,
};

type AppointmentRow = Awaited<ReturnType<ReturnType<typeof baseQuery>['all']>>[number];

const toAppointment = (row: AppointmentRow): Appointment => ({
  id: row.id,
  status: row.status,
  startsAt: new Date(row.startsAt).toISOString(),
  endsAt: new Date(row.endsAt).toISOString(),
  service: { id: row.serviceId, name: row.serviceName, packageName: row.packageName },
  staff: { id: row.staffId, displayName: row.staffName },
  client: {
    id: row.clientId,
    name: row.clientName,
    phone: row.clientPhone,
    email: row.clientEmail,
  },
  branch: { id: row.branchId, name: row.branchName },
  priceMinor: row.priceMinor,
  currency: row.currency,
  paymentMethod: row.paymentMethod,
  discountMinor: row.discountMinor,
  promoCode: row.promoCode,
  notes: row.notes,
  createdAt: new Date(row.createdAt).toISOString(),
});

const baseQuery = (db: Database) =>
  db
    .select(appointmentColumns)
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(staff, eq(staff.id, appointments.staffId))
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(branches, eq(branches.id, appointments.branchId));

export const findAppointment = async (
  db: Database,
  tenantId: string,
  id: string,
): Promise<Appointment | null> => {
  const row = await baseQuery(db)
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.id, id)))
    .get();
  return row ? toAppointment(row) : null;
};

export const findAppointmentByHold = async (
  db: Database,
  tenantId: string,
  holdId: string,
): Promise<Appointment | null> => {
  const row = await baseQuery(db)
    .where(and(eq(appointments.tenantId, tenantId), eq(appointments.holdId, holdId)))
    .get();
  return row ? toAppointment(row) : null;
};

export const listAppointments = async (
  db: Database,
  tenantId: string,
  range: {
    from: number;
    to: number;
    staffId?: string;
    clientId?: string;
    /** Only these branches; null or missing means every branch. */
    branchIds?: string[] | null;
  },
): Promise<Appointment[]> => {
  const filters = [
    eq(appointments.tenantId, tenantId),
    gte(appointments.startsAt, range.from),
    lt(appointments.startsAt, range.to),
  ];
  if (range.staffId) filters.push(eq(appointments.staffId, range.staffId));
  if (range.clientId) filters.push(eq(appointments.clientId, range.clientId));
  if (range.branchIds) {
    if (range.branchIds.length === 0) return [];
    filters.push(inArray(appointments.branchId, range.branchIds));
  }
  const rows = await baseQuery(db)
    .where(and(...filters))
    .orderBy(asc(appointments.startsAt))
    .all();
  return rows.map(toAppointment);
};

export const changeStatus = async (
  db: Database,
  tenantId: string,
  appointmentId: string,
  from: AppointmentStatus,
  to: AppointmentStatus,
  /** Null when the client did it themselves from the Client Portal. */
  actorUserId: string | null,
): Promise<void> => {
  await db.batch([
    db
      .update(appointments)
      .set({ status: to, updatedAt: Date.now() })
      .where(and(eq(appointments.tenantId, tenantId), eq(appointments.id, appointmentId))),
    db.insert(appointmentEvents).values({
      id: newId(),
      tenantId,
      appointmentId,
      type: 'status_changed',
      actorUserId,
      data: { from, to },
    }),
  ]);
};

/** A person's visits across their client records, newest first. */
export const listForClients = async (
  db: Database,
  tenantId: string,
  clientIds: string[],
  limit = 50,
): Promise<Appointment[]> => {
  if (clientIds.length === 0) return [];
  const rows = await baseQuery(db)
    .where(and(eq(appointments.tenantId, tenantId), inArray(appointments.clientId, clientIds)))
    .orderBy(desc(appointments.startsAt))
    .limit(limit)
    .all();
  return rows.map(toAppointment);
};
