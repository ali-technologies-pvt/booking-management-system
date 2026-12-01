import { and, count, eq, gte, inArray } from 'drizzle-orm';
import { createMiddleware } from 'hono/factory';
import {
  allFeatures,
  defaultPlatformSettings,
  planFeatureLabels,
  planFeaturesSchema,
  platformSettingsSchema,
  type PlanFeature,
  type PlanFeatures,
  type PlatformSettings,
} from '@platform/contracts';
import {
  appointments,
  branches,
  plans,
  platformSettings,
  staff,
  subscriptions,
  type Database,
} from '@platform/db';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';

/**
 * What a business's plan lets it do. A business with no subscription row (made before plans
 * existed, or by hand) gets every feature and no limits, so nothing ever breaks by accident.
 */
export interface Entitlements {
  planId: string | null;
  planName: string | null;
  features: PlanFeatures;
  maxStaff: number | null;
  maxBookingsPerMonth: number | null;
  maxBranches: number | null;
}

export const loadEntitlements = async (db: Database, tenantId: string): Promise<Entitlements> => {
  const row = await db
    .select({
      planId: plans.id,
      planName: plans.name,
      features: plans.features,
      maxStaff: plans.maxStaff,
      maxBookingsPerMonth: plans.maxBookingsPerMonth,
      maxBranches: plans.maxBranches,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.tenantId, tenantId))
    .get();
  if (!row) {
    return {
      planId: null,
      planName: null,
      features: allFeatures,
      maxStaff: null,
      maxBookingsPerMonth: null,
      maxBranches: null,
    };
  }
  return {
    planId: row.planId,
    planName: row.planName,
    features: planFeaturesSchema.catch(allFeatures).parse(row.features),
    maxStaff: row.maxStaff,
    maxBookingsPerMonth: row.maxBookingsPerMonth,
    maxBranches: row.maxBranches,
  };
};

/** Refuses the request when the business's plan does not include the feature. */
export const requireFeature = (feature: PlanFeature) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const plan = await loadEntitlements(c.var.db, c.var.auth.tenantId);
    if (!plan.features[feature]) {
      throw new AppError(
        'PLAN_LIMIT',
        `${planFeatureLabels[feature]} is not part of the ${plan.planName ?? 'current'} plan. Upgrade to turn it on.`,
        { feature },
      );
    }
    await next();
  });

export const monthStart = (nowMs = Date.now()) => {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

export const usage = async (db: Database, tenantId: string, nowMs = Date.now()) => {
  const [staffCount, bookings, branchCount] = await Promise.all([
    db
      .select({ n: count() })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.active, true)))
      .get(),
    db
      .select({ n: count() })
      .from(appointments)
      .where(
        and(
          eq(appointments.tenantId, tenantId),
          gte(appointments.createdAt, monthStart(nowMs)),
          inArray(appointments.status, [
            'pending_payment',
            'confirmed',
            'checked_in',
            'completed',
            'no_show',
          ]),
        ),
      )
      .get(),
    db
      .select({ n: count() })
      .from(branches)
      .where(and(eq(branches.tenantId, tenantId), eq(branches.active, true)))
      .get(),
  ]);
  return {
    staff: staffCount?.n ?? 0,
    bookingsThisMonth: bookings?.n ?? 0,
    branches: branchCount?.n ?? 0,
  };
};

export const assertCanAddStaff = async (db: Database, tenantId: string) => {
  const plan = await loadEntitlements(db, tenantId);
  if (plan.maxStaff === null) return;
  const { staff: current } = await usage(db, tenantId);
  if (current >= plan.maxStaff) {
    throw new AppError(
      'PLAN_LIMIT',
      `The ${plan.planName} plan allows ${plan.maxStaff} team members. Upgrade to add more.`,
      { limit: 'maxStaff' },
    );
  }
};

/** Opening (or re-opening) a branch counts against the plan's branch limit. */
export const assertCanAddBranch = async (db: Database, tenantId: string) => {
  const plan = await loadEntitlements(db, tenantId);
  if (plan.maxBranches === null) return;
  const { branches: current } = await usage(db, tenantId);
  if (current >= plan.maxBranches) {
    throw new AppError(
      'PLAN_LIMIT',
      plan.maxBranches === 1
        ? `The ${plan.planName} plan is for one location. Upgrade to add branches.`
        : `The ${plan.planName} plan allows ${plan.maxBranches} branches. Upgrade to add more.`,
      { limit: 'maxBranches' },
    );
  }
};

/** `online` changes the wording: clients never hear about the business's plan. */
export const assertCanTakeBooking = async (db: Database, tenantId: string, online: boolean) => {
  const plan = await loadEntitlements(db, tenantId);
  if (plan.maxBookingsPerMonth === null) return;
  const { bookingsThisMonth } = await usage(db, tenantId);
  if (bookingsThisMonth >= plan.maxBookingsPerMonth) {
    throw new AppError(
      'PLAN_LIMIT',
      online
        ? 'Online booking is paused for this business right now. Please call them to book.'
        : `This month's ${plan.maxBookingsPerMonth} bookings on the ${plan.planName} plan are used up. Upgrade to keep booking.`,
      { limit: 'maxBookingsPerMonth' },
    );
  }
};

const SETTINGS_KEY = 'console';

export const readSettings = async (db: Database): Promise<PlatformSettings> => {
  const row = await db
    .select({ value: platformSettings.value })
    .from(platformSettings)
    .where(eq(platformSettings.key, SETTINGS_KEY))
    .get();
  return platformSettingsSchema
    .catch(defaultPlatformSettings)
    .parse({ ...defaultPlatformSettings, ...(row?.value as object | undefined) });
};

export const writeSettings = async (db: Database, value: PlatformSettings) => {
  await db
    .insert(platformSettings)
    .values({ key: SETTINGS_KEY, value, updatedAt: Date.now() })
    .onConflictDoUpdate({
      target: platformSettings.key,
      set: { value, updatedAt: Date.now() },
    });
};
