import { and, eq } from 'drizzle-orm';
import {
  businessProfileSchema,
  emptyProfile,
  brandingSchema,
  currentBranding,
  defaultBranding,
  defaultTenantSettings,
  tenantSettingsSchema,
  type Branding,
  type BusinessProfile,
  type TenantSettings,
} from '@platform/contracts';
import { branches, tenants, type Database } from '@platform/db';
import type { TenantContext } from '../../env';

export type TenantRecord = TenantContext;

export interface BranchRecord {
  id: string;
  name: string;
  timezone: string;
}

/** JSON columns are parsed through their schema, so old or hand-edited rows fall back to defaults. */
const toRecord = (row: typeof tenants.$inferSelect): TenantRecord => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  country: row.country,
  currency: row.currency,
  status: row.status,
  branding: currentBranding(brandingSchema.catch(defaultBranding).parse(row.branding)),
  settings: tenantSettingsSchema.catch(defaultTenantSettings).parse(row.settings),
});

export const findTenantById = async (db: Database, id: string): Promise<TenantRecord | null> => {
  const row = await db.select().from(tenants).where(eq(tenants.id, id)).get();
  return row ? toRecord(row) : null;
};

export const findTenantBySlug = async (
  db: Database,
  slug: string,
): Promise<TenantRecord | null> => {
  const row = await db.select().from(tenants).where(eq(tenants.slug, slug)).get();
  return row ? toRecord(row) : null;
};

/** The MVP has one branch per tenant; multi-branch arrives in Phase 2. */
export const findDefaultBranch = async (db: Database, tenantId: string): Promise<BranchRecord> => {
  const row = await db
    .select({ id: branches.id, name: branches.name, timezone: branches.timezone })
    .from(branches)
    .where(and(eq(branches.tenantId, tenantId), eq(branches.isDefault, true)))
    .get();
  if (!row) throw new Error(`Tenant ${tenantId} has no default branch`);
  return row;
};

export const updateBranding = async (
  db: Database,
  tenantId: string,
  branding: Branding,
): Promise<void> => {
  await db.update(tenants).set({ branding, updatedAt: Date.now() }).where(eq(tenants.id, tenantId));
};

export const updateSettings = async (
  db: Database,
  tenantId: string,
  settings: TenantSettings,
): Promise<void> => {
  await db.update(tenants).set({ settings, updatedAt: Date.now() }).where(eq(tenants.id, tenantId));
};

export const readProfile = async (db: Database, tenantId: string): Promise<BusinessProfile> => {
  const row = await db
    .select({ profile: tenants.profile })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .get();
  return businessProfileSchema.catch(emptyProfile).parse(row?.profile ?? {});
};

export const updateProfile = async (
  db: Database,
  tenantId: string,
  profile: BusinessProfile,
): Promise<void> => {
  await db.update(tenants).set({ profile, updatedAt: Date.now() }).where(eq(tenants.id, tenantId));
};
