import { Hono } from 'hono';
import {
  idSchema,
  newTicketInputSchema,
  ticketReplyInputSchema,
  type MyPlan,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import { currentUser } from '../auth/auth.service';
import { loadSubscription } from './console.service';
import { loadEntitlements, readSettings, usage } from './entitlements';
import { listTickets, loadTicket, openTicket, replyToTicket } from './support.service';

/** What a business sees about its own plan, and its support conversations with the platform. */
export const accountRoutes = new Hono<AppEnv>()
  .get('/account/plan', requireAuth, async (c) => {
    const tenantId = c.var.auth.tenantId;
    const [subscription, plan, used, settings] = await Promise.all([
      loadSubscription(c.var.db, tenantId),
      loadEntitlements(c.var.db, tenantId),
      usage(c.var.db, tenantId),
      readSettings(c.var.db),
    ]);
    const data: MyPlan = {
      subscription,
      features: plan.features,
      limits: {
        maxStaff: plan.maxStaff,
        maxBookingsPerMonth: plan.maxBookingsPerMonth,
        maxBranches: plan.maxBranches,
      },
      usage: used,
      announcement: settings.announcement,
      supportEmail: settings.supportEmail,
      impersonated: Boolean(c.var.auth.impersonatorId),
    };
    return c.json({ data });
  })
  .use('/support/*', requireAuth, requirePermission('manageStaff'))
  .get('/support/tickets', async (c) =>
    c.json({ data: await listTickets(c.var.db, { tenantId: c.var.auth.tenantId }) }),
  )
  .post('/support/tickets', async (c) => {
    const input = parse(newTicketInputSchema, await readJson(c.req.raw));
    const me = await currentUser(c.var.db, c.var.auth);
    return c.json({ data: await openTicket(c.var.db, c.var.auth.tenantId, me.name, input) }, 201);
  })
  .get('/support/tickets/:id', async (c) =>
    c.json({
      data: await loadTicket(c.var.db, parse(idSchema, c.req.param('id')), c.var.auth.tenantId),
    }),
  )
  .post('/support/tickets/:id/reply', async (c) => {
    const { body } = parse(ticketReplyInputSchema, await readJson(c.req.raw));
    const me = await currentUser(c.var.db, c.var.auth);
    const ticket = await replyToTicket(
      c.var.db,
      parse(idSchema, c.req.param('id')),
      { author: 'business', name: me.name, tenantId: c.var.auth.tenantId },
      body,
    );
    return c.json({ data: ticket });
  });
