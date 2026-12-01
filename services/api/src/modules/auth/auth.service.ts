import { and, eq } from 'drizzle-orm';
import type { LoginInput, Session } from '@platform/contracts';
import { linkedStaffId } from '../team/team.service';
import { auditLogs, memberships, tenants, users, type Database } from '@platform/db';
import type { AuthContext } from '../../env';
import { AppError } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { DUMMY_HASH, verifyPassword } from '../../lib/password';
import { issueAccessToken } from '../../lib/tokens';

/**
 * Signs a staff member in to one business. Wrong email, wrong password and "not a member
 * of this business" all return the same INVALID_CREDENTIALS, so attackers cannot probe
 * which emails exist.
 */
export const login = async (
  db: Database,
  input: LoginInput,
  jwtSecret: string,
  ip: string | null,
): Promise<Session> => {
  const row = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      role: memberships.role,
      branchIds: memberships.branchIds,
      tenantId: tenants.id,
      tenantSlug: tenants.slug,
      tenantName: tenants.name,
      tenantStatus: tenants.status,
    })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(and(eq(users.email, input.email), eq(tenants.slug, input.tenantSlug.toLowerCase())))
    .get();

  const passwordOk = await verifyPassword(input.password, row?.passwordHash ?? DUMMY_HASH);
  if (!row || !passwordOk)
    throw new AppError('INVALID_CREDENTIALS', 'Email or password is incorrect');
  if (row.tenantStatus !== 'active')
    throw new AppError('TENANT_SUSPENDED', 'This account is suspended');

  const auth: AuthContext = { userId: row.userId, tenantId: row.tenantId, role: row.role };
  const { token, expiresAt } = await issueAccessToken(auth, jwtSecret);

  await db.insert(auditLogs).values({
    id: newId(),
    tenantId: row.tenantId,
    actorUserId: row.userId,
    action: 'user.login',
    entity: 'user',
    entityId: row.userId,
    ip,
  });

  return {
    accessToken: token,
    expiresAt,
    user: {
      id: row.userId,
      name: row.name,
      email: row.email,
      role: row.role,
      staffId: await linkedStaffId(db, row.tenantId, row.userId),
      branchIds: row.role === 'owner' ? null : (row.branchIds ?? null),
    },
    tenant: { id: row.tenantId, slug: row.tenantSlug, name: row.tenantName },
  };
};

export const currentUser = async (db: Database, auth: AuthContext) => {
  const row = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      photo: users.photoPath,
    })
    .from(users)
    .where(eq(users.id, auth.userId))
    .get();
  if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
  return {
    ...row,
    role: auth.role,
    staffId: await linkedStaffId(db, auth.tenantId, auth.userId),
    branchIds: auth.branchIds ?? null,
  };
};
