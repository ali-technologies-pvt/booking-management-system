import { eq } from 'drizzle-orm';
import { customerAccounts } from '@platform/db';
import { readPhoto, removeProfilePhoto, storeProfilePhoto } from '../../lib/photos';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  customerLoginInputSchema,
  customerSignupInputSchema,
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
  updateCustomerInputSchema,
  verifyEmailInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { AppError } from '../../lib/errors';
import { readCustomerToken } from '../../lib/tokens';
import { parse, readJson } from '../../lib/validate';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { resolvePublicTenant } from '../../middleware/tenant';
import { listForClients } from '../appointments/appointments.repository';
import { toClientBooking } from '../client-bookings/client-bookings.service';
import {
  accountsOverview,
  clientIdsFor,
  findAccount,
  logInCustomer,
  requestPasswordReset,
  resendVerification,
  resetPassword,
  signUpCustomer,
  toAccount,
  updateCustomer,
  verifyEmail,
} from './customers.service';

/** A signed-in client of this business. Use after resolvePublicTenant. */
const requireCustomer = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
  if (!token) throw new AppError('UNAUTHENTICATED', 'Please sign in');
  const { accountId, tenantId } = await readCustomerToken(token, c.env.JWT_SECRET);
  if (tenantId !== c.var.tenant.id) throw new AppError('UNAUTHENTICATED', 'Please sign in');
  c.set('customerAccountId', accountId);
  await next();
});

/**
 * Client accounts on the booking site. Add Cloudflare rate-limit rules on login and
 * forgot-password, like the promo code check.
 */
export const customerRoutes = new Hono<AppEnv>()
  .use('/public/account/*', resolvePublicTenant)
  .post('/public/account/signup', async (c) => {
    const input = parse(customerSignupInputSchema, await readJson(c.req.raw));
    return c.json({ data: await signUpCustomer(c.var.db, c.env, c.var.tenant, input) }, 201);
  })
  .post('/public/account/login', async (c) => {
    const input = parse(customerLoginInputSchema, await readJson(c.req.raw));
    return c.json({ data: await logInCustomer(c.var.db, c.env, c.var.tenant, input) });
  })
  .post('/public/account/forgot', async (c) => {
    const { email } = parse(forgotPasswordInputSchema, await readJson(c.req.raw));
    await requestPasswordReset(c.var.db, c.env, c.var.tenant, email);
    return c.json({ data: { sent: true } });
  })
  .post('/public/account/reset', async (c) => {
    const { token, password } = parse(resetPasswordInputSchema, await readJson(c.req.raw));
    return c.json({
      data: await resetPassword(c.var.db, c.env, c.var.tenant, token, password),
    });
  })
  .post('/public/account/verify', async (c) => {
    const { token } = parse(verifyEmailInputSchema, await readJson(c.req.raw));
    return c.json({ data: await verifyEmail(c.var.db, c.var.tenant, token) });
  })
  .get('/public/account/me', requireCustomer, async (c) => {
    const row = await findAccount(c.var.db, c.var.tenant.id, c.var.customerAccountId);
    if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    return c.json({ data: toAccount(row) });
  })
  .put('/public/account/me', requireCustomer, async (c) => {
    const input = parse(updateCustomerInputSchema, await readJson(c.req.raw));
    return c.json({
      data: await updateCustomer(c.var.db, c.var.tenant, c.var.customerAccountId, input),
    });
  })
  .post('/public/account/photo', requireCustomer, async (c) => {
    const { db, tenant } = c.var;
    const row = await findAccount(db, tenant.id, c.var.customerAccountId);
    if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    const file = await readPhoto(c.req.raw);
    const photoPath = await storeProfilePhoto(c.env, tenant.id, file, row.photoPath);
    await db
      .update(customerAccounts)
      .set({ photoPath, updatedAt: Date.now() })
      .where(eq(customerAccounts.id, row.id));
    return c.json({ data: toAccount({ ...row, photoPath }) });
  })
  .delete('/public/account/photo', requireCustomer, async (c) => {
    const { db, tenant } = c.var;
    const row = await findAccount(db, tenant.id, c.var.customerAccountId);
    if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    await db
      .update(customerAccounts)
      .set({ photoPath: null, updatedAt: Date.now() })
      .where(eq(customerAccounts.id, row.id));
    await removeProfilePhoto(c.env, tenant.id, row.photoPath);
    return c.json({ data: toAccount({ ...row, photoPath: null }) });
  })
  .post('/public/account/resend-verification', requireCustomer, async (c) => {
    await resendVerification(c.var.db, c.env, c.var.tenant, c.var.customerAccountId);
    return c.json({ data: { sent: true } });
  })
  .get('/public/account/bookings', requireCustomer, async (c) => {
    const row = await findAccount(c.var.db, c.var.tenant.id, c.var.customerAccountId);
    if (!row) throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    const visits = await listForClients(
      c.var.db,
      c.var.tenant.id,
      await clientIdsFor(c.var.db, row),
    );
    const bookings = await Promise.all(
      visits.map((a) => toClientBooking(c.var.db, c.env, c.var.tenant, a)),
    );
    return c.json({ data: bookings });
  })

  /* What the business sees --------------------------------------------------------------- */
  .get('/customer-accounts', requireAuth, requirePermission('manageBookings'), async (c) =>
    c.json({ data: await accountsOverview(c.var.db, c.var.auth.tenantId) }),
  );
