import { and, asc, eq, inArray, max } from 'drizzle-orm';
import type {
  AddTeamLoginInput,
  ChangePasswordInput,
  Role,
  TeamLogin,
  TeamLoginCreated,
  UpdateTeamLoginInput,
} from '@platform/contracts';
import { auditLogs, branches, memberships, staff, users, type Database } from '@platform/db';
import type { AuthContext } from '../../env';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { hashPassword, verifyPassword } from '../../lib/password';
import { temporaryPassword } from '../console/console.service';

const iso = (ms: number) => new Date(ms).toISOString();

/** The calendar column linked to a login, or null for reception and back-office logins. */
export const linkedStaffId = async (
  db: Database,
  tenantId: string,
  userId: string,
): Promise<string | null> =>
  (
    await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.tenantId, tenantId), eq(staff.userId, userId)))
      .get()
  )?.id ?? null;

/** Managers may hand out every role except owner and manager; only owners can make those. */
const assertMayGrant = (actor: AuthContext, role: Role) => {
  if ((role === 'owner' || role === 'manager') && actor.role !== 'owner') {
    throw new AppError('FORBIDDEN', 'Only an owner can give owner or manager access');
  }
};

/**
 * Branch access someone may hand out: real branches of this business, and only branches the
 * giver can see themselves. Someone limited to some branches cannot give "every branch".
 */
const checkBranchAccess = async (
  db: Database,
  actor: AuthContext,
  wanted: string[] | null,
): Promise<string[] | null> => {
  if (wanted === null) {
    if (actor.branchIds) throw new AppError('FORBIDDEN', 'Pick from your own branches');
    return null;
  }
  const unique = [...new Set(wanted)];
  const own = await db
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.tenantId, actor.tenantId), inArray(branches.id, unique)))
    .all();
  if (own.length !== unique.length) throw notFound('Branch');
  if (actor.branchIds && unique.some((id) => !actor.branchIds?.includes(id))) {
    throw new AppError('FORBIDDEN', 'Pick from your own branches');
  }
  return unique;
};

const audit = (db: Database, actor: AuthContext, action: string, userId: string, note: string) =>
  db.insert(auditLogs).values({
    id: newId(),
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action,
    entity: 'user',
    entityId: userId,
    note,
  });

export const listTeamLogins = async (db: Database, tenantId: string): Promise<TeamLogin[]> => {
  const [rows, links, logins] = await Promise.all([
    db
      .select({
        userId: users.id,
        name: users.name,
        email: users.email,
        role: memberships.role,
        branchIds: memberships.branchIds,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.tenantId, tenantId))
      .orderBy(asc(memberships.createdAt))
      .all(),
    db
      .select({ id: staff.id, userId: staff.userId })
      .from(staff)
      .where(eq(staff.tenantId, tenantId))
      .all(),
    db
      .select({ userId: auditLogs.actorUserId, last: max(auditLogs.at) })
      .from(auditLogs)
      .where(and(eq(auditLogs.tenantId, tenantId), eq(auditLogs.action, 'user.login')))
      .groupBy(auditLogs.actorUserId)
      .all(),
  ]);
  const order: Role[] = ['owner', 'manager', 'receptionist', 'practitioner'];
  return rows
    .map((row) => {
      const last = logins.find((l) => l.userId === row.userId)?.last ?? null;
      return {
        userId: row.userId,
        name: row.name,
        email: row.email,
        role: row.role,
        staffId: links.find((l) => l.userId === row.userId)?.id ?? null,
        branchIds: row.role === 'owner' ? null : (row.branchIds ?? null),
        lastLoginAt: last ? iso(last) : null,
        joinedAt: iso(row.joinedAt),
      };
    })
    .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
};

const findLogin = async (db: Database, tenantId: string, userId: string) => {
  const login = (await listTeamLogins(db, tenantId)).find((l) => l.userId === userId);
  if (!login) throw notFound('Team login');
  return login;
};

const assertStaff = async (db: Database, tenantId: string, staffId: string) => {
  const row = await db
    .select({ id: staff.id, userId: staff.userId })
    .from(staff)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.id, staffId)))
    .get();
  if (!row) throw notFound('Team member');
  return row;
};

/** Points a staff column at a login, unlinking whatever that login or column had before. */
const linkStaff = (db: Database, tenantId: string, userId: string, staffId: string | null) => [
  db
    .update(staff)
    .set({ userId: null })
    .where(and(eq(staff.tenantId, tenantId), eq(staff.userId, userId))),
  ...(staffId
    ? [
        db
          .update(staff)
          .set({ userId })
          .where(and(eq(staff.tenantId, tenantId), eq(staff.id, staffId))),
      ]
    : []),
];

export const addTeamLogin = async (
  db: Database,
  actor: AuthContext,
  input: AddTeamLoginInput,
): Promise<TeamLoginCreated> => {
  const tenantId = actor.tenantId;
  assertMayGrant(actor, input.role);
  if (input.staffId) {
    const column = await assertStaff(db, tenantId, input.staffId);
    if (column.userId)
      throw new AppError('VALIDATION_FAILED', 'This team member already has a login');
  }
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, input.email))
    .get();
  if (existing) {
    const member = await db
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.userId, existing.id), eq(memberships.tenantId, tenantId)))
      .get();
    if (member) throw new AppError('EMAIL_TAKEN', 'This email already has a login here');
  }
  const userId = existing?.id ?? newId();
  const password = existing ? null : temporaryPassword();
  const branchIds =
    input.role === 'owner' ? null : await checkBranchAccess(db, actor, input.branchIds);
  const steps = [
    db.insert(memberships).values({ userId, tenantId, role: input.role, branchIds }),
    ...linkStaff(db, tenantId, userId, input.staffId),
    audit(db, actor, 'team.login_added', userId, `${input.email} as ${input.role}`),
  ] as const;
  if (password) {
    await db.batch([
      db.insert(users).values({
        id: userId,
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(password),
      }),
      ...steps,
    ]);
  } else {
    await db.batch(steps);
  }
  return { login: await findLogin(db, tenantId, userId), temporaryPassword: password };
};

const ownerCount = async (db: Database, tenantId: string) =>
  (await listTeamLogins(db, tenantId)).filter((l) => l.role === 'owner').length;

export const updateTeamLogin = async (
  db: Database,
  actor: AuthContext,
  userId: string,
  input: UpdateTeamLoginInput,
): Promise<TeamLogin> => {
  const tenantId = actor.tenantId;
  const current = await findLogin(db, tenantId, userId);
  if (current.role === 'owner' && actor.role !== 'owner') {
    throw new AppError('FORBIDDEN', 'Only an owner can change an owner');
  }
  const role = input.role ?? current.role;
  const staffId = input.staffId === undefined ? current.staffId : input.staffId;
  assertMayGrant(actor, role);
  if (current.role === 'owner' && role !== 'owner' && (await ownerCount(db, tenantId)) <= 1) {
    throw new AppError('VALIDATION_FAILED', 'A business needs at least one owner');
  }
  if (role === 'practitioner' && !staffId) {
    throw new AppError('VALIDATION_FAILED', 'Choose which team member this login is for');
  }
  if (staffId && staffId !== current.staffId) {
    const column = await assertStaff(db, tenantId, staffId);
    if (column.userId && column.userId !== userId) {
      throw new AppError('VALIDATION_FAILED', 'This team member already has a login');
    }
  }
  const branchIds =
    role === 'owner'
      ? null
      : input.branchIds === undefined
        ? current.branchIds
        : await checkBranchAccess(db, actor, input.branchIds);
  await db.batch([
    db
      .update(memberships)
      .set({ role, branchIds })
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId))),
    ...linkStaff(db, tenantId, userId, staffId),
    audit(db, actor, 'team.login_changed', userId, `${current.role} to ${role}`),
  ]);
  return findLogin(db, tenantId, userId);
};

export const removeTeamLogin = async (
  db: Database,
  actor: AuthContext,
  userId: string,
): Promise<void> => {
  const tenantId = actor.tenantId;
  if (userId === actor.userId)
    throw new AppError('VALIDATION_FAILED', 'You cannot remove your own login');
  const current = await findLogin(db, tenantId, userId);
  if (current.role === 'owner' && actor.role !== 'owner') {
    throw new AppError('FORBIDDEN', 'Only an owner can remove an owner');
  }
  if (current.role === 'owner' && (await ownerCount(db, tenantId)) <= 1) {
    throw new AppError('VALIDATION_FAILED', 'A business needs at least one owner');
  }
  await db.batch([
    db
      .delete(memberships)
      .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, userId))),
    ...linkStaff(db, tenantId, userId, null),
    audit(db, actor, 'team.login_removed', userId, current.email),
  ]);
};

/** A fresh one-time password for someone who forgot theirs. */
export const resetTeamPassword = async (
  db: Database,
  actor: AuthContext,
  userId: string,
): Promise<{ temporaryPassword: string }> => {
  const current = await findLogin(db, actor.tenantId, userId);
  if (current.role === 'owner' && actor.role !== 'owner') {
    throw new AppError('FORBIDDEN', 'Only an owner can reset an owner');
  }
  const password = temporaryPassword();
  await db.batch([
    db
      .update(users)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(users.id, userId)),
    audit(db, actor, 'team.password_reset', userId, current.email),
  ]);
  return { temporaryPassword: password };
};

export const changeOwnPassword = async (
  db: Database,
  auth: AuthContext,
  input: ChangePasswordInput,
): Promise<void> => {
  const user = await db
    .select({ hash: users.passwordHash })
    .from(users)
    .where(eq(users.id, auth.userId))
    .get();
  if (!user || !(await verifyPassword(input.currentPassword, user.hash))) {
    throw new AppError('INVALID_CREDENTIALS', 'Your current password is not right');
  }
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.newPassword) })
    .where(eq(users.id, auth.userId));
};
