import { Hono } from 'hono';
import {
  bookingLinkKeySchema,
  createFormInputSchema,
  formsStatusQuerySchema,
  formStarters,
  idSchema,
  manageBookingUrl,
  saveFormInputSchema,
  submitFormInputSchema,
  voidFormInputSchema,
} from '@platform/contracts';
import { signBookingLink } from '@platform/secrets';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { parse, readJson } from '../../lib/validate';
import { openBookingLink } from '../client-bookings/client-bookings.service';
import { auditRecord } from '../records/records.service';
import {
  createForm,
  formsForBooking,
  formsStatus,
  getForm,
  listForms,
  listPatientForms,
  loadSubmission,
  removeForm,
  saveForm,
  submitForm,
  teamAppointment,
  voidSubmission,
} from './forms.service';

/**
 * Client forms.
 *   /v1/forms/*                         the business writes its forms (owners and managers)
 *   /v1/forms/status, /v1/forms/link    who still has forms to fill in, and the link to send
 *   /v1/records/.../forms               signed forms in the patient record (clinical roles)
 *   /v1/public/my-bookings/:id/forms    the client fills in and signs, from their booking link
 */
export const formRoutes = new Hono<AppEnv>()
  .use('/forms', requireAuth)
  .use('/forms/*', requireAuth)
  .get('/forms/status', requirePermission('viewFormStatus'), async (c) => {
    const { ids } = parse(formsStatusQuerySchema, { ids: c.req.query('ids') ?? '' });
    return c.json({ data: await formsStatus(c.var.db, c.var.auth.tenantId, ids) });
  })
  /** The client's private booking link, opened on a clinic tablet or sent to them again. */
  .post('/forms/link/:appointmentId', requirePermission('viewFormStatus'), async (c) => {
    const { db, auth, tenant } = c.var;
    const appointment = await teamAppointment(
      db,
      auth.tenantId,
      parse(idSchema, c.req.param('appointmentId')),
    );
    const key = await signBookingLink(appointment.id, c.env.ENCRYPTION_KEY);
    await auditRecord(db, auth, 'forms.link_opened', 'appointment', appointment.id);
    return c.json({
      data: {
        url: `${manageBookingUrl(c.env.CLIENT_PORTAL_URL, tenant.slug, appointment.id, key)}#forms`,
      },
    });
  })
  .use('/forms', requirePermission('manageForms'))
  .use('/forms/*', requirePermission('manageForms'))
  .get('/forms', async (c) => c.json({ data: await listForms(c.var.db, c.var.auth.tenantId) }))
  .get('/forms/starters', (c) => c.json({ data: formStarters }))
  .post('/forms', async (c) => {
    const input = parse(createFormInputSchema, await readJson(c.req.raw));
    return c.json({ data: await createForm(c.var.db, c.var.auth, input) }, 201);
  })
  .get('/forms/:id', async (c) =>
    c.json({
      data: await getForm(c.var.db, c.var.auth.tenantId, parse(idSchema, c.req.param('id'))),
    }),
  )
  .put('/forms/:id', async (c) => {
    const input = parse(saveFormInputSchema, await readJson(c.req.raw));
    const id = parse(idSchema, c.req.param('id'));
    return c.json({ data: await saveForm(c.var.db, c.var.auth, id, input) });
  })
  .delete('/forms/:id', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    return c.json({ data: await removeForm(c.var.db, c.var.auth, id) });
  })

  // Signed forms live in the patient record; recordRoutes has already signed the person in.
  .use('/records/forms/*', requirePermission('viewRecords'))
  .get('/records/patients/:id/forms', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    return c.json({ data: await listPatientForms(db, auth.tenantId, id) });
  })
  .get('/records/forms/:id', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    const form = await loadSubmission(db, c.env.ENCRYPTION_KEY, auth.tenantId, id);
    await auditRecord(db, auth, 'forms.viewed', 'form_submission', id);
    return c.json({ data: form });
  })
  /** The PDF is made in the browser; this leaves the line in the audit log. */
  .post('/records/forms/:id/exported', async (c) => {
    const { db, auth } = c.var;
    const id = parse(idSchema, c.req.param('id'));
    await loadSubmission(db, c.env.ENCRYPTION_KEY, auth.tenantId, id);
    await auditRecord(db, auth, 'forms.exported', 'form_submission', id);
    return c.json({ data: null });
  })
  .post('/records/forms/:id/void', async (c) => {
    const { reason } = parse(voidFormInputSchema, await readJson(c.req.raw));
    const id = parse(idSchema, c.req.param('id'));
    await voidSubmission(c.var.db, c.var.auth, id, reason);
    return c.json({
      data: await loadSubmission(c.var.db, c.env.ENCRYPTION_KEY, c.var.auth.tenantId, id),
    });
  });

/** The client's side: their booking's forms, opened with the private booking link. */
// clientBookingRoutes already resolves the business for every /public/my-bookings/* path.
export const publicFormRoutes = new Hono<AppEnv>()
  .get('/public/my-bookings/:id/forms', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const key = parse(bookingLinkKeySchema, c.req.query('key'));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    return c.json({ data: await formsForBooking(c.var.db, c.var.tenant.id, appointment) });
  })
  .post('/public/my-bookings/:id/forms/:templateId', async (c) => {
    const id = parse(idSchema, c.req.param('id'));
    const templateId = parse(idSchema, c.req.param('templateId'));
    const { key, ...input } = parse(submitFormInputSchema, await readJson(c.req.raw));
    const appointment = await openBookingLink(c.var.db, c.env, c.var.tenant, id, key);
    const forms = await submitForm(
      c.var.db,
      c.env.ENCRYPTION_KEY,
      c.var.tenant.id,
      appointment,
      templateId,
      input,
      {
        ip: c.req.header('CF-Connecting-IP') ?? null,
        userAgent: c.req.header('User-Agent') ?? null,
      },
    );
    return c.json({ data: forms }, 201);
  });
