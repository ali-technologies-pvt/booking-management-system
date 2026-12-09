import { Hono } from 'hono';
import { z } from 'zod';
import {
  availabilityDaysQuerySchema,
  availabilityQuerySchema,
  createBookingInputSchema,
  createHoldInputSchema,
  idSchema,
} from '@platform/contracts';
import type { AppEnv } from '../../env';
import { resolvePublicTenant } from '../../middleware/tenant';
import { parse, readJson } from '../../lib/validate';
import { getAvailability, getAvailabilityDays } from '../availability/availability.service';
import { toClientBooking } from '../client-bookings/client-bookings.service';
import { confirmBooking, holdSlot, releaseSlot } from './bookings.service';

const releaseHoldParams = z.object({ holdId: idSchema, staffId: idSchema });

/** Everything the public booking site needs: free times, holding a slot, and booking it. */
export const bookingRoutes = new Hono<AppEnv>()
  .use('/public/*', resolvePublicTenant)
  .get('/public/availability', async (c) => {
    const query = parse(availabilityQuerySchema, c.req.query());
    return c.json({ data: await getAvailability(c.var.db, c.env, c.var.tenant, query) });
  })
  .get('/public/availability/days', async (c) => {
    const query = parse(availabilityDaysQuerySchema, c.req.query());
    return c.json({ data: await getAvailabilityDays(c.var.db, c.env, c.var.tenant, query) });
  })
  .post('/public/holds', async (c) => {
    const input = parse(createHoldInputSchema, await readJson(c.req.raw));
    return c.json({ data: await holdSlot(c.var.db, c.env, c.var.tenant, input) }, 201);
  })
  .delete('/public/holds/:holdId', async (c) => {
    const { holdId, staffId } = parse(releaseHoldParams, {
      holdId: c.req.param('holdId'),
      staffId: c.req.query('staffId'),
    });
    await releaseSlot(c.env, c.var.tenant.id, staffId, holdId);
    return c.body(null, 204);
  })
  .post('/public/bookings', async (c) => {
    const input = parse(createBookingInputSchema, await readJson(c.req.raw));
    const { appointment, created } = await confirmBooking(c.var.db, c.env, c.var.tenant, input);
    // Only what the client needs, plus the private key for their "manage my booking" link.
    return c.json(
      { data: await toClientBooking(c.var.db, c.env, c.var.tenant, appointment) },
      created ? 201 : 200,
    );
  });
