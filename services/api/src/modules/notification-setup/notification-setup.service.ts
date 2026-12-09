import { desc, eq, ne } from 'drizzle-orm';
import {
  notificationSetupRequestSchema,
  type NotificationOverview,
  type NotificationSetup,
  type NotificationSetupRequest,
  type UpdateNotificationSetupInput,
} from '@platform/contracts';
import { notificationSetups, tenants, type Database } from '@platform/db';
import { listIntegrations } from '../integrations/integrations.service';

const iso = (ms: number) => new Date(ms).toISOString();

export const findSetup = async (
  db: Database,
  tenantId: string,
): Promise<NotificationSetup | null> => {
  const row = await db
    .select()
    .from(notificationSetups)
    .where(eq(notificationSetups.tenantId, tenantId))
    .get();
  if (!row) return null;
  return {
    status: row.status,
    // Parsed so older or hand-edited rows still come back in the current shape.
    details: notificationSetupRequestSchema.parse(row.details),
    adminNote: row.adminNote,
    requestedAt: iso(row.requestedAt),
    updatedAt: iso(row.updatedAt),
  };
};

/** The setup request, where WhatsApp and SMS stand, and email (always on). */
export const notificationOverview = async (
  db: Database,
  encryptionKey: string,
  tenantId: string,
): Promise<NotificationOverview> => {
  const [setup, integrations] = await Promise.all([
    findSetup(db, tenantId),
    listIntegrations(db, encryptionKey, tenantId),
  ]);
  const pick = (kind: 'whatsapp' | 'sms') =>
    integrations.find((i) => i.kind === kind) ?? {
      kind,
      connected: false,
      status: null,
      summary: null,
    };
  return { setup, whatsapp: pick('whatsapp'), sms: pick('sms'), emailOn: true };
};

/** The business asks us to set up their messaging. Asking again updates the details. */
export const requestSetup = async (
  db: Database,
  tenantId: string,
  userId: string,
  details: NotificationSetupRequest,
): Promise<NotificationSetup> => {
  const now = Date.now();
  await db
    .insert(notificationSetups)
    .values({ tenantId, status: 'requested', details, requestedBy: userId })
    .onConflictDoUpdate({
      target: notificationSetups.tenantId,
      // A live setup stays live when the details are updated.
      set: { details, requestedBy: userId, updatedAt: now },
    });
  const setup = await findSetup(db, tenantId);
  if (!setup) throw new Error('Setup missing after saving');
  return setup;
};

/** The platform team moves the setup along: requested, in progress, live. */
export const updateSetupStatus = async (
  db: Database,
  tenantId: string,
  input: UpdateNotificationSetupInput,
): Promise<NotificationSetup | null> => {
  const existing = await findSetup(db, tenantId);
  if (!existing) {
    // Set up without a request (e.g. over the phone): start a record with what we know.
    await db.insert(notificationSetups).values({
      tenantId,
      status: input.status,
      details: notificationSetupRequestSchema.parse({
        contactName: 'Set up by the platform team',
        contactPhone: '+10000000000',
        displayName: 'Business',
      }),
      adminNote: input.adminNote,
    });
  } else {
    await db
      .update(notificationSetups)
      .set({ status: input.status, adminNote: input.adminNote, updatedAt: Date.now() })
      .where(eq(notificationSetups.tenantId, tenantId));
  }
  return findSetup(db, tenantId);
};

/** Businesses waiting on the platform team, newest request first, for the Super Admin. */
export const pendingSetups = async (db: Database) => {
  const rows = await db
    .select({
      tenantId: notificationSetups.tenantId,
      tenantName: tenants.name,
      tenantSlug: tenants.slug,
      status: notificationSetups.status,
      requestedAt: notificationSetups.requestedAt,
    })
    .from(notificationSetups)
    .innerJoin(tenants, eq(tenants.id, notificationSetups.tenantId))
    .where(ne(notificationSetups.status, 'live'))
    .orderBy(desc(notificationSetups.requestedAt))
    .all();
  return rows.map((r) => ({ ...r, requestedAt: iso(r.requestedAt) }));
};
