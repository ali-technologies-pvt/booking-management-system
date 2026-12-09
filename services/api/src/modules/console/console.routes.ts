import { Hono } from 'hono';
import { z } from 'zod';
import {
  notificationTestInputSchema,
  updateNotificationSetupInputSchema,
  addPlatformAdminInputSchema,
  addTenantUserInputSchema,
  auditQuerySchema,
  changeRoleInputSchema,
  createTenantInputSchema,
  idSchema,
  impersonateInputSchema,
  planInputSchema,
  platformEmailTestInputSchema,
  platformSettingsSchema,
  recordPaymentInputSchema,
  subscriptionInputSchema,
  ticketReplyInputSchema,
  ticketStatusSchema,
  updateTenantInputSchema,
  type EmailSuppression,
  type PlatformEmailStatus,
  type Session,
} from '@platform/contracts';
import { emailSuppressions, notifications, platformAdmins, tenants } from '@platform/db';
import { emailSettingsFromEnv, sampleBookingEmail, sendEmail } from '@platform/email';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import type { AppEnv } from '../../env';
import {
  removeIntegration,
  saveIntegration,
  sendTestMessage,
} from '../integrations/integrations.service';
import {
  findSetup,
  notificationOverview,
  pendingSetups,
  updateSetupStatus,
} from '../notification-setup/notification-setup.service';
import { findTenantById } from '../tenants/tenants.repository';
import { AppError, notFound } from '../../lib/errors';
import { issueAccessToken, IMPERSONATION_MINUTES } from '../../lib/tokens';
import { parse, readJson } from '../../lib/validate';
import { tenantDetail } from '../platform/platform.repository';
import {
  addPlatformAdmin,
  addTenantUser,
  audit,
  auditTrail,
  billingOverview,
  changeTenantUserRole,
  createTenant,
  deletePlan,
  deleteTenant,
  findOwner,
  listPayments,
  listPlans,
  listPlatformAdmins,
  listTenantUsers,
  loadSubscription,
  recordPayment,
  removePlatformAdmin,
  removeTenantUser,
  resetTenantUserPassword,
  savePlan,
  setSubscription,
  tenantGrowth,
  updateTenant,
  type Actor,
} from './console.service';
import { readSettings, writeSettings } from './entitlements';
import { listTickets, loadTicket, replyToTicket, setTicketStatus } from './support.service';

/**
 * The Super Admin control panel. Mounted under /v1/platform after the platform routes, so
 * their requirePlatformAdmin middleware already guards every route here.
 */

const actorOf = (c: {
  var: AppEnv['Variables'];
  req: { header: (n: string) => string | undefined };
}): Actor => ({
  adminId: c.var.platformAdminId,
  ip: c.req.header('CF-Connecting-IP') ?? null,
});

const tenantIdParam = (value: string) => parse(idSchema, value);

const tenantOrThrow = async (db: AppEnv['Variables']['db'], id: string) => {
  const tenant = await findTenantById(db, id);
  if (!tenant) throw notFound('Business');
  return tenant;
};

export const consoleRoutes = new Hono<AppEnv>()
  /* Plans ------------------------------------------------------------------ */
  .get('/plans', async (c) => c.json({ data: await listPlans(c.var.db) }))
  .post('/plans', async (c) => {
    const input = parse(planInputSchema, await readJson(c.req.raw));
    return c.json({ data: await savePlan(c.var.db, actorOf(c), null, input) }, 201);
  })
  .put('/plans/:id', async (c) => {
    const input = parse(planInputSchema, await readJson(c.req.raw));
    const id = parse(idSchema, c.req.param('id'));
    return c.json({ data: await savePlan(c.var.db, actorOf(c), id, input) });
  })
  .delete('/plans/:id', async (c) => {
    await deletePlan(c.var.db, actorOf(c), parse(idSchema, c.req.param('id')));
    return c.body(null, 204);
  })

  /* Billing ---------------------------------------------------------------- */
  .get('/billing', async (c) => c.json({ data: await billingOverview(c.var.db) }))
  .get('/billing/payments', async (c) =>
    c.json({ data: await listPayments(c.var.db, { limit: 200 }) }),
  )
  .get('/growth', async (c) => c.json({ data: await tenantGrowth(c.var.db) }))

  /* Business accounts ------------------------------------------------------ */
  .post('/tenants', async (c) => {
    const input = parse(createTenantInputSchema, await readJson(c.req.raw));
    const { tenantId, temporaryPassword } = await createTenant(c.var.db, actorOf(c), input);
    return c.json(
      { data: { tenant: await tenantDetail(c.var.db, tenantId), temporaryPassword } },
      201,
    );
  })
  .put('/tenants/:id', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const input = parse(updateTenantInputSchema, await readJson(c.req.raw));
    await updateTenant(c.var.db, actorOf(c), id, input);
    return c.json({ data: await tenantDetail(c.var.db, id) });
  })
  .delete('/tenants/:id', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const confirmSlug = parse(z.string(), c.req.query('confirm') ?? '');
    await deleteTenant(c.var.db, actorOf(c), id, confirmSlug);
    return c.body(null, 204);
  })
  .get('/tenants/:id/subscription', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    return c.json({ data: await loadSubscription(c.var.db, id) });
  })
  .put('/tenants/:id/subscription', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const input = parse(subscriptionInputSchema, await readJson(c.req.raw));
    return c.json({ data: await setSubscription(c.var.db, actorOf(c), id, input) });
  })
  .get('/tenants/:id/payments', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    return c.json({ data: await listPayments(c.var.db, { tenantId: id }) });
  })
  .post('/tenants/:id/payments', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const input = parse(recordPaymentInputSchema, await readJson(c.req.raw));
    return c.json({ data: await recordPayment(c.var.db, actorOf(c), id, input) }, 201);
  })
  /* Messaging set up for the business ("we do it for you") ---------------- */
  .get('/notification-setups', async (c) => c.json({ data: await pendingSetups(c.var.db) }))
  .get('/tenants/:id/notifications', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    await tenantOrThrow(c.var.db, id);
    return c.json({ data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, id) });
  })
  .put('/tenants/:id/notifications/status', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    await tenantOrThrow(c.var.db, id);
    const input = parse(updateNotificationSetupInputSchema, await readJson(c.req.raw));
    await updateSetupStatus(c.var.db, id, input);
    await audit(c.var.db, actorOf(c), 'platform.messaging_status', 'tenant', id, id, input.status);
    return c.json({ data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, id) });
  })
  .put('/tenants/:id/notifications/:kind', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const kind = parse(z.enum(['whatsapp', 'sms']), c.req.param('kind'));
    const tenant = await tenantOrThrow(c.var.db, id);
    await saveIntegration(c.var.db, c.env.ENCRYPTION_KEY, tenant, kind, await readJson(c.req.raw));
    // Credentials entered means the work has started.
    const current = await findSetup(c.var.db, id);
    if (!current || current.status === 'requested') {
      await updateSetupStatus(c.var.db, id, {
        status: 'in_progress',
        adminNote: current?.adminNote ?? null,
      });
    }
    await audit(c.var.db, actorOf(c), 'platform.messaging_saved', 'tenant', id, id, kind);
    return c.json({ data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, id) });
  })
  .delete('/tenants/:id/notifications/:kind', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const kind = parse(z.enum(['whatsapp', 'sms']), c.req.param('kind'));
    await tenantOrThrow(c.var.db, id);
    await removeIntegration(c.var.db, id, kind);
    await audit(c.var.db, actorOf(c), 'platform.messaging_removed', 'tenant', id, id, kind);
    return c.json({ data: await notificationOverview(c.var.db, c.env.ENCRYPTION_KEY, id) });
  })
  .post('/tenants/:id/notifications/test', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const tenant = await tenantOrThrow(c.var.db, id);
    const input = parse(notificationTestInputSchema, await readJson(c.req.raw));
    const result = await sendTestMessage(c.var.db, c.env.ENCRYPTION_KEY, tenant, input);
    await audit(
      c.var.db,
      actorOf(c),
      'platform.messaging_test',
      'tenant',
      id,
      id,
      `${input.channel}: ${result.ok ? 'sent' : 'failed'}`,
    );
    return c.json({ data: result });
  })
  .get('/tenants/:id/users', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    return c.json({ data: await listTenantUsers(c.var.db, id) });
  })
  .post('/tenants/:id/users', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const input = parse(addTenantUserInputSchema, await readJson(c.req.raw));
    return c.json({ data: await addTenantUser(c.var.db, actorOf(c), id, input) }, 201);
  })
  .patch('/tenants/:id/users/:userId', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const { role } = parse(changeRoleInputSchema, await readJson(c.req.raw));
    await changeTenantUserRole(c.var.db, actorOf(c), id, c.req.param('userId'), role);
    return c.json({ data: await listTenantUsers(c.var.db, id) });
  })
  .delete('/tenants/:id/users/:userId', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    await removeTenantUser(c.var.db, actorOf(c), id, c.req.param('userId'));
    return c.body(null, 204);
  })
  .post('/tenants/:id/users/:userId/reset-password', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    return c.json({
      data: await resetTenantUserPassword(c.var.db, actorOf(c), id, c.req.param('userId')),
    });
  })

  /**
   * Signs the admin in to the business as its owner, for support. The token lasts an hour,
   * carries the admin's id, and the start is written to the business's audit history.
   */
  .post('/tenants/:id/impersonate', async (c) => {
    const id = tenantIdParam(c.req.param('id'));
    const { reason } = parse(impersonateInputSchema, await readJson(c.req.raw));
    const tenant = await c.var.db
      .select({ id: tenants.id, slug: tenants.slug, name: tenants.name, status: tenants.status })
      .from(tenants)
      .where(eq(tenants.id, id))
      .get();
    if (!tenant) throw notFound('Business');
    if (tenant.status !== 'active') {
      throw new AppError('TENANT_SUSPENDED', 'Reactivate the business before signing in as it');
    }
    const owner = await findOwner(c.var.db, id);
    if (!owner) throw new AppError('VALIDATION_FAILED', 'This business has no owner to sign in as');

    const { token, expiresAt } = await issueAccessToken(
      { userId: owner.id, tenantId: id, role: 'owner', impersonatorId: c.var.platformAdminId },
      c.env.JWT_SECRET,
    );
    await audit(
      c.var.db,
      actorOf(c),
      'platform.impersonated',
      'tenant',
      id,
      id,
      `${reason} (${IMPERSONATION_MINUTES} min as ${owner.email})`,
    );
    const session: Session = {
      accessToken: token,
      expiresAt,
      user: {
        id: owner.id,
        name: owner.name,
        email: owner.email,
        role: 'owner',
        staffId: null,
        branchIds: null,
      },
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name },
    };
    return c.json({ data: session });
  })

  /* Settings, audit, team -------------------------------------------------- */
  .get('/settings', async (c) => c.json({ data: await readSettings(c.var.db) }))
  .put('/settings', async (c) => {
    const input = parse(platformSettingsSchema, await readJson(c.req.raw));
    await writeSettings(c.var.db, input);
    await audit(c.var.db, actorOf(c), 'platform.settings_changed', 'platform', null, null);
    return c.json({ data: await readSettings(c.var.db) });
  })
  .get('/email', async (c) => {
    const since = Date.now() - 7 * 86_400_000;
    const counts = await c.var.db
      .select({ status: notifications.status, n: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.channel, 'email'), gte(notifications.createdAt, since)))
      .groupBy(notifications.status)
      .all();
    const lastFailure = await c.var.db
      .select({ error: notifications.error })
      .from(notifications)
      .where(and(eq(notifications.channel, 'email'), eq(notifications.status, 'failed')))
      .orderBy(desc(notifications.createdAt))
      .get();
    const status: PlatformEmailStatus = {
      configured: emailSettingsFromEnv(c.env) !== null,
      provider: emailSettingsFromEnv(c.env)?.provider ?? null,
      from: c.env.EMAIL_FROM || null,
      sent7d: counts.find((row) => row.status === 'sent')?.n ?? 0,
      failed7d: counts.find((row) => row.status === 'failed')?.n ?? 0,
      lastError: lastFailure?.error ?? null,
      // Brevo blocks hard bounces and spam reports on its own; Resend needs our webhook.
      bounceTracking: Boolean(c.env.BREVO_API_KEY) || Boolean(c.env.RESEND_WEBHOOK_SECRET),
      suppressedCount:
        (
          await c.var.db
            .select({ n: sql<number>`count(*)` })
            .from(emailSuppressions)
            .get()
        )?.n ?? 0,
    };
    return c.json({ data: status });
  })
  .get('/email/suppressions', async (c) => {
    const rows: EmailSuppression[] = await c.var.db
      .select()
      .from(emailSuppressions)
      .orderBy(desc(emailSuppressions.createdAt))
      .limit(50)
      .all();
    return c.json({ data: rows });
  })
  // For an address that was fixed (mailbox created again) or a spam report made by mistake.
  .delete('/email/suppressions/:email', async (c) => {
    const email = decodeURIComponent(c.req.param('email')).trim().toLowerCase();
    await c.var.db.delete(emailSuppressions).where(eq(emailSuppressions.email, email)).run();
    await audit(c.var.db, actorOf(c), 'platform.email_unblocked', 'platform', null, null, email);
    return c.json({ data: null });
  })
  .post('/email/test', async (c) => {
    const { to } = parse(platformEmailTestInputSchema, await readJson(c.req.raw));
    const settings = emailSettingsFromEnv(c.env);
    if (!settings) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Email is not set up yet. Add the Brevo key and run the deploy again.',
      );
    }
    const email = sampleBookingEmail();
    const result = await sendEmail(settings, { to, ...email, fromName: 'Lumière Skin Clinic' });
    await audit(c.var.db, actorOf(c), 'platform.email_test', 'platform', null, null, to);
    return c.json({
      data: result.ok
        ? { ok: true as const, error: null }
        : { ok: false as const, error: result.error },
    });
  })
  .get('/audit', async (c) => {
    const query = parse(auditQuerySchema, {
      tenantId: c.req.query('tenantId') || undefined,
      action: c.req.query('action') || undefined,
      before: c.req.query('before') || undefined,
    });
    return c.json({ data: await auditTrail(c.var.db, query) });
  })
  .get('/admins', async (c) => c.json({ data: await listPlatformAdmins(c.var.db) }))
  .post('/admins', async (c) => {
    const input = parse(addPlatformAdminInputSchema, await readJson(c.req.raw));
    return c.json({ data: await addPlatformAdmin(c.var.db, actorOf(c), input) }, 201);
  })
  .delete('/admins/:id', async (c) => {
    await removePlatformAdmin(c.var.db, actorOf(c), c.req.param('id'));
    return c.body(null, 204);
  })

  /* Support ---------------------------------------------------------------- */
  .get('/support', async (c) => {
    const status = c.req.query('status');
    return c.json({
      data: await listTickets(c.var.db, {
        status: status ? parse(ticketStatusSchema, status) : undefined,
        tenantId: c.req.query('tenantId') || undefined,
      }),
    });
  })
  .get('/support/:id', async (c) => c.json({ data: await loadTicket(c.var.db, c.req.param('id')) }))
  .post('/support/:id/reply', async (c) => {
    const input = parse(ticketReplyInputSchema, await readJson(c.req.raw));
    const admin = await c.var.db
      .select({ name: platformAdmins.name })
      .from(platformAdmins)
      .where(eq(platformAdmins.id, c.var.platformAdminId))
      .get();
    const ticket = await replyToTicket(
      c.var.db,
      c.req.param('id'),
      { author: 'platform', name: admin?.name ?? 'Support' },
      input.body,
      input.status,
    );
    return c.json({ data: ticket });
  })
  .patch('/support/:id', async (c) => {
    const { status } = parse(z.object({ status: ticketStatusSchema }), await readJson(c.req.raw));
    return c.json({ data: await setTicketStatus(c.var.db, c.req.param('id'), status) });
  });
