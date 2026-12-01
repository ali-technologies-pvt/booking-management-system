import { Hono } from 'hono';
import {
  asBooked,
  checkPromoQuerySchema,
  discountFor,
  idSchema,
  promotionInputSchema,
  promotionProblem,
  type PromoCheck,
} from '@platform/contracts';
import { requireFeature } from '../console/entitlements';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { AppError, notFound } from '../../lib/errors';
import { parse, readJson } from '../../lib/validate';
import { findService } from '../catalog/catalog.repository';
import {
  createPromotion,
  deletePromotion,
  findPromotionByCode,
  listPromotions,
  updatePromotion,
} from './promotions.repository';

// Drizzle wraps the database's own message, so look at the cause too.
const isDuplicate = (error: unknown) =>
  String(error).includes('UNIQUE') ||
  String((error as { cause?: unknown })?.cause).includes('UNIQUE');

/** The business's own promo codes. Same permission as editing services and prices. */
export const promotionRoutes = new Hono<AppEnv>()
  .use('/promotions/*', requireAuth, requirePermission('manageCatalog'))
  .get('/promotions', async (c) =>
    c.json({ data: await listPromotions(c.var.db, c.var.auth.tenantId) }),
  )
  .post('/promotions', requireFeature('promoCodes'), async (c) => {
    const input = parse(promotionInputSchema, await readJson(c.req.raw));
    try {
      return c.json({ data: await createPromotion(c.var.db, c.var.auth.tenantId, input) }, 201);
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError('VALIDATION_FAILED', 'You already have a code with this name');
      throw error;
    }
  })
  .put('/promotions/:id', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const input = parse(promotionInputSchema, await readJson(c.req.raw));
    try {
      const updated = await updatePromotion(c.var.db, c.var.auth.tenantId, id, input);
      if (!updated) throw notFound('Promo code');
      return c.json({ data: updated });
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError('VALIDATION_FAILED', 'You already have a code with this name');
      throw error;
    }
  })
  .delete('/promotions/:id', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    if (!(await deletePromotion(c.var.db, c.var.auth.tenantId, id))) throw notFound('Promo code');
    return c.body(null, 204);
  })

  /**
   * Lets the booking page show the new price. Every failure gives the same answer, so this
   * cannot be used to find out which codes exist. Add a Cloudflare rate-limit rule on it.
   */
  .get('/public/promotions/check', resolvePublicTenant, async (c) => {
    const { serviceId, packageId, code } = parse(checkPromoQuerySchema, c.req.query());
    const [promo, found] = await Promise.all([
      findPromotionByCode(c.var.db, c.var.tenant.id, code),
      findService(c.var.db, c.var.tenant.id, serviceId),
    ]);
    const service = found ? asBooked(found, packageId)?.service : undefined;
    const invalid: PromoCheck = {
      valid: false,
      discountMinor: 0,
      finalPriceMinor: service?.priceMinor ?? 0,
    };
    if (!promo || !service || promotionProblem(promo, Date.now())) return c.json({ data: invalid });
    const discountMinor = discountFor(service.priceMinor, promo);
    return c.json({
      data: { valid: true, discountMinor, finalPriceMinor: service.priceMinor - discountMinor },
    });
  });
