import { Hono } from 'hono';
import {
  bookingLinkInputSchema,
  bookingLinkKeySchema,
  idSchema,
  payInputSchema,
  rescheduleBookingInputSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { resolvePublicTenant } from '../../middleware/tenant';
import { parse, readJson } from '../../lib/validate';
import { startCheckout } from '../payments/payments.service';
import {
  cancelByClient,
  openBookingLink,
  rescheduleByClient,
  toClientBooking,
} from './client-bookings.service';

/**
 * Client Portal "My bookings": a client opens their private booking link to see, cancel or
 * move that booking. The key travels in the query string for reads and in the body for changes.
 */
export const clientBookingRoutes = new Hono<AppEnv>()
  .use('/public/my-bookings/*', resolvePublicTenant)
  .get('/public/my-bookings/:id', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const key = parse(bookingLinkKeySchema, c.req.query('key'));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    return c.json({ data: await toClientBooking(c.var.db, c.env, c.var.tenant, appointment) });
  })
  .post('/public/my-bookings/:id/cancel', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const { key } = parse(bookingLinkInputSchema, await readJson(c.req.raw));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    const cancelled = await cancelByClient(c.var.db, c.env, c.var.tenant, appointment);
    return c.json({ data: await toClientBooking(c.var.db, c.env, c.var.tenant, cancelled) });
  })
  .post('/public/my-bookings/:id/pay', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const { key } = parse(payInputSchema, await readJson(c.req.raw));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    const checkout = await startCheckout(
      c.var.db,
      c.env,
      c.var.tenant,
      appointment,
      key,
      fetch,
      Date.now(),
      c.env.API_PUBLIC_URL || new URL(c.req.url).origin,
    );
    return c.json({ data: checkout });
  })
  .post('/public/my-bookings/:id/reschedule', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const { key, startsAt } = parse(rescheduleBookingInputSchema, await readJson(c.req.raw));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    const moved = await rescheduleByClient(c.var.db, c.env, c.var.tenant, appointment, startsAt);
    return c.json({ data: await toClientBooking(c.var.db, c.env, c.var.tenant, moved) });
  });
