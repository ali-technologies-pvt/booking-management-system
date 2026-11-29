import { eq } from 'drizzle-orm';
import {
  currencyByCountry,
  defaultBranding,
  defaultTenantSettings,
  type PublicTenant,
  type Session,
  type SignupInput,
} from '@platform/contracts';
import { auditLogs, branches, memberships, tenants, users, type Database } from '@platform/db';
import { AppError } from '../../lib/errors';
import { takesOnlinePayments } from '../payments/payments.repository';
import { newId } from '../../lib/ids';
import { hashPassword } from '../../lib/password';
import { issueAccessToken } from '../../lib/tokens';
import { findDefaultBranch, findTenantBySlug, type TenantRecord } from './tenants.repository';
import { readSettings } from '../console/entitlements';
import { startSubscription } from '../console/console.service';
import { plans } from '@platform/db';

/**
 * Creates a new business with its first branch and owner account, then signs the owner in.
 * Everything is written in one D1 batch, so a half-created tenant can never exist.
 */
export const signUpBusiness = async (
  db: Database,
  input: SignupInput,
  jwtSecret: string,
): Promise<Session> => {
  const platform = await readSettings(db);
  if (!platform.signupOpen) {
    throw new AppError(
      'SIGNUP_CLOSED',
      'New sign-ups are closed right now. Contact us and we will set up your account.',
    );
  }
  const defaultPlan = platform.defaultPlanId
    ? await db
        .select({ id: plans.id })
        .from(plans)
        .where(eq(plans.id, platform.defaultPlanId))
        .get()
    : undefined;
  if (await findTenantBySlug(db, input.slug)) {
    throw new AppError('SLUG_TAKEN', 'That web address is already in use. Try another one.');
  }
  const existingUser = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .get();
  if (existingUser) {
    throw new AppError('EMAIL_TAKEN', 'An account with this email already exists. Please sign in.');
  }

  const tenantId = newId();
  const userId = newId();
  const passwordHash = await hashPassword(input.password);

  await db.batch([
    db.insert(tenants).values({
      id: tenantId,
      slug: input.slug,
      name: input.businessName,
      country: input.country,
      currency: currencyByCountry[input.country],
      branding: defaultBranding,
      settings: defaultTenantSettings,
    }),
    db.insert(branches).values({
      id: newId(),
      tenantId,
      name: input.businessName,
      timezone: input.timezone,
      isDefault: true,
    }),
    db
      .insert(users)
      .values({ id: userId, email: input.email, name: input.ownerName, passwordHash }),
    db.insert(memberships).values({ userId, tenantId, role: 'owner' }),
    ...(defaultPlan ? [startSubscription(db, tenantId, defaultPlan.id, platform.trialDays)] : []),
    db.insert(auditLogs).values({
      id: newId(),
      tenantId,
      actorUserId: userId,
      action: 'tenant.created',
      entity: 'tenant',
      entityId: tenantId,
    }),
  ]);

  const { token, expiresAt } = await issueAccessToken(
    { userId, tenantId, role: 'owner' },
    jwtSecret,
  );
  return {
    accessToken: token,
    expiresAt,
    user: { id: userId, name: input.ownerName, email: input.email, role: 'owner' },
    tenant: { id: tenantId, slug: input.slug, name: input.businessName },
  };
};

/** The tenant details the public booking site is allowed to see. */
export const toPublicTenant = async (db: Database, tenant: TenantRecord): Promise<PublicTenant> => {
  const branch = await findDefaultBranch(db, tenant.id);
  return {
    id: tenant.id,
    slug: tenant.slug,
    name: tenant.name,
    country: tenant.country,
    currency: tenant.currency,
    timezone: branch.timezone,
    branding: tenant.branding,
    onlinePayments: await takesOnlinePayments(db, tenant.id, tenant.currency),
  };
};
