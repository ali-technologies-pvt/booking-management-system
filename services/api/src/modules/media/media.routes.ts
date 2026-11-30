import { and, eq, isNull, max } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { idSchema, imageTypes, MAX_IMAGE_BYTES } from '@platform/contracts';
import { mediaAssets, services, type Database } from '@platform/db';
import type { AppEnv } from '../../env';
import { requireAuth, requirePermission } from '../../middleware/auth';
import { AppError, notFound } from '../../lib/errors';
import { newId } from '../../lib/ids';
import { parse, readJson } from '../../lib/validate';
import { listMedia, toMedia } from '../catalog/catalog.repository';

/**
 * Photos for services and for the business profile, stored in KV. A photo with no service is
 * part of the business's own gallery; the first one is its cover.
 */

const MAX_PER_SERVICE = 10;
const MAX_IN_GALLERY = 16;

const extension: Record<(typeof imageTypes)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

const isImageType = (type: string): type is (typeof imageTypes)[number] =>
  (imageTypes as readonly string[]).includes(type);

const scopeFilter = (tenantId: string, serviceId: string | null) =>
  and(
    eq(mediaAssets.tenantId, tenantId),
    serviceId ? eq(mediaAssets.serviceId, serviceId) : isNull(mediaAssets.serviceId),
  );

const listScope = async (db: Database, tenantId: string, serviceId: string | null) =>
  (await listMedia(db, tenantId, serviceId ? [serviceId] : null)).map(toMedia);

const orderInputSchema = z.object({
  serviceId: idSchema.nullable(),
  ids: z.array(idSchema).max(MAX_IN_GALLERY),
});

const altInputSchema = z.object({ alt: z.string().trim().max(140).nullable() });

export const mediaRoutes = new Hono<AppEnv>()
  /** Public and cached for a year: a key never points at different bytes. */
  .get('/media/:key{.+}', async (c) => {
    // Patient photos and letterheads are private and only served through /v1/records.
    if (c.req.param('key').startsWith('private/')) throw notFound('Photo');
    const { value, metadata } = await c.env.MEDIA.getWithMetadata<{ contentType: string }>(
      c.req.param('key'),
      'arrayBuffer',
    );
    if (!value) throw notFound('Photo');
    return c.body(value, 200, {
      'Content-Type': metadata?.contentType ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
  })
  .use('/settings/media/*', requireAuth, requirePermission('manageCatalog'))
  .use('/settings/media', requireAuth, requirePermission('manageCatalog'))
  .get('/settings/media', async (c) => {
    const serviceId = c.req.query('serviceId') || null;
    return c.json({ data: await listScope(c.var.db, c.var.auth.tenantId, serviceId) });
  })
  .post('/settings/media', async (c) => {
    const tenantId = c.var.auth.tenantId;
    const form = await c.req.formData().catch(() => null);
    const file = form?.get('file') as unknown as Blob | string | null | undefined;
    if (!form || typeof file === 'string' || !file) {
      throw new AppError('VALIDATION_FAILED', 'Choose a photo to upload');
    }
    if (!isImageType(file.type)) {
      throw new AppError('VALIDATION_FAILED', 'Use a JPG, PNG, WebP or AVIF photo');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new AppError('VALIDATION_FAILED', 'Photos can be up to 5 MB');
    }
    const rawService = form.get('serviceId');
    const serviceId =
      typeof rawService === 'string' && rawService ? parse(idSchema, rawService) : null;
    const rawAlt = form.get('alt');
    const alt = typeof rawAlt === 'string' && rawAlt.trim() ? rawAlt.trim().slice(0, 140) : null;

    if (serviceId) {
      const owned = await c.var.db
        .select({ id: services.id })
        .from(services)
        .where(and(eq(services.id, serviceId), eq(services.tenantId, tenantId)))
        .get();
      if (!owned) throw notFound('Service');
    }
    const existing = await listMedia(c.var.db, tenantId, serviceId ? [serviceId] : null);
    const limit = serviceId ? MAX_PER_SERVICE : MAX_IN_GALLERY;
    if (existing.length >= limit) {
      throw new AppError('VALIDATION_FAILED', `Up to ${limit} photos here. Remove one first.`);
    }
    const last = await c.var.db
      .select({ n: max(mediaAssets.sortOrder) })
      .from(mediaAssets)
      .where(scopeFilter(tenantId, serviceId))
      .get();

    const id = newId();
    const key = `${tenantId}/${id}.${extension[file.type]}`;
    await c.env.MEDIA.put(key, await file.arrayBuffer(), {
      metadata: { contentType: file.type },
    });
    await c.var.db.insert(mediaAssets).values({
      id,
      tenantId,
      serviceId,
      key,
      contentType: file.type,
      bytes: file.size,
      alt,
      sortOrder: (last?.n ?? -1) + 1,
      createdAt: Date.now(),
    });
    return c.json({ data: await listScope(c.var.db, tenantId, serviceId) }, 201);
  })
  .put('/settings/media/order', async (c) => {
    const tenantId = c.var.auth.tenantId;
    const { serviceId, ids } = parse(orderInputSchema, await readJson(c.req.raw));
    const rows = await listMedia(c.var.db, tenantId, serviceId ? [serviceId] : null);
    const known = new Set(rows.map((r) => r.id));
    const order = ids.filter((id) => known.has(id));
    const updates = order.map((id, index) =>
      c.var.db
        .update(mediaAssets)
        .set({ sortOrder: index })
        .where(and(eq(mediaAssets.id, id), eq(mediaAssets.tenantId, tenantId))),
    );
    const [first, ...rest] = updates;
    if (first) await c.var.db.batch([first, ...rest]);
    return c.json({ data: await listScope(c.var.db, tenantId, serviceId) });
  })
  .patch('/settings/media/:id', async (c) => {
    const tenantId = c.var.auth.tenantId;
    const id = parse(idSchema, c.req.param('id'));
    const { alt } = parse(altInputSchema, await readJson(c.req.raw));
    const row = await c.var.db
      .update(mediaAssets)
      .set({ alt })
      .where(and(eq(mediaAssets.id, id), eq(mediaAssets.tenantId, tenantId)))
      .returning({ serviceId: mediaAssets.serviceId })
      .get();
    if (!row) throw notFound('Photo');
    return c.json({ data: await listScope(c.var.db, tenantId, row.serviceId) });
  })
  .delete('/settings/media/:id', async (c) => {
    const tenantId = c.var.auth.tenantId;
    const id = parse(idSchema, c.req.param('id'));
    const row = await c.var.db
      .delete(mediaAssets)
      .where(and(eq(mediaAssets.id, id), eq(mediaAssets.tenantId, tenantId)))
      .returning({ key: mediaAssets.key })
      .get();
    if (!row) throw notFound('Photo');
    await c.env.MEDIA.delete(row.key);
    return c.body(null, 204);
  });
