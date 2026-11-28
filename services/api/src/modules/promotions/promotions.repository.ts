import { and, asc, eq, sql } from 'drizzle-orm';
import type { Promotion, PromotionInput } from '@platform/contracts';
import { promotions, type Database } from '@platform/db';
import { newId } from '../../lib/ids';

type Row = typeof promotions.$inferSelect;

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
const ms = (value: string | null) => (value === null ? null : Date.parse(value));

const toPromotion = (row: Row): Promotion => ({
  id: row.id,
  code: row.code,
  discountType: row.discountType,
  value: row.value,
  startsAt: iso(row.startsAt),
  endsAt: iso(row.endsAt),
  maxUses: row.maxUses,
  usedCount: row.usedCount,
  active: row.active,
  createdAt: new Date(row.createdAt).toISOString(),
});

export const listPromotions = async (db: Database, tenantId: string): Promise<Promotion[]> =>
  (
    await db
      .select()
      .from(promotions)
      .where(eq(promotions.tenantId, tenantId))
      .orderBy(asc(promotions.code))
      .all()
  ).map(toPromotion);

export const findPromotionByCode = async (
  db: Database,
  tenantId: string,
  code: string,
): Promise<Promotion | null> => {
  const row = await db
    .select()
    .from(promotions)
    .where(and(eq(promotions.tenantId, tenantId), eq(promotions.code, code)))
    .get();
  return row ? toPromotion(row) : null;
};

export const createPromotion = async (
  db: Database,
  tenantId: string,
  input: PromotionInput,
): Promise<Promotion> => {
  const row = await db
    .insert(promotions)
    .values({
      id: newId(),
      tenantId,
      code: input.code,
      discountType: input.discountType,
      value: input.value,
      startsAt: ms(input.startsAt),
      endsAt: ms(input.endsAt),
      maxUses: input.maxUses,
      active: input.active,
    })
    .returning()
    .get();
  return toPromotion(row);
};

export const updatePromotion = async (
  db: Database,
  tenantId: string,
  id: string,
  input: PromotionInput,
): Promise<Promotion | null> => {
  const row = await db
    .update(promotions)
    .set({
      code: input.code,
      discountType: input.discountType,
      value: input.value,
      startsAt: ms(input.startsAt),
      endsAt: ms(input.endsAt),
      maxUses: input.maxUses,
      active: input.active,
    })
    .where(and(eq(promotions.tenantId, tenantId), eq(promotions.id, id)))
    .returning()
    .get();
  return row ? toPromotion(row) : null;
};

export const deletePromotion = async (db: Database, tenantId: string, id: string) => {
  const rows = await db
    .delete(promotions)
    .where(and(eq(promotions.tenantId, tenantId), eq(promotions.id, id)))
    .returning({ id: promotions.id })
    .all();
  return rows.length > 0;
};

/**
 * Uses one redemption, but only if the limit allows it. The check and the increment are one
 * statement, so two clients racing for the last use cannot both get it.
 */
export const redeemPromotion = async (
  db: Database,
  tenantId: string,
  id: string,
): Promise<boolean> => {
  const rows = await db
    .update(promotions)
    .set({ usedCount: sql`${promotions.usedCount} + 1` })
    .where(
      and(
        eq(promotions.tenantId, tenantId),
        eq(promotions.id, id),
        eq(promotions.active, true),
        sql`(${promotions.maxUses} IS NULL OR ${promotions.usedCount} < ${promotions.maxUses})`,
      ),
    )
    .returning({ id: promotions.id })
    .all();
  return rows.length > 0;
};

/** Gives a redemption back, for a booking that did not go through after all. */
export const releasePromotion = async (db: Database, tenantId: string, id: string) => {
  await db
    .update(promotions)
    .set({ usedCount: sql`max(${promotions.usedCount} - 1, 0)` })
    .where(and(eq(promotions.tenantId, tenantId), eq(promotions.id, id)));
};
