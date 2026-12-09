import { imageTypes, MAX_IMAGE_BYTES } from '@platform/contracts';
import type { Env } from '../env';
import { AppError } from './errors';
import { newId } from './ids';

const extension: Record<(typeof imageTypes)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

const isImageType = (type: string): type is (typeof imageTypes)[number] =>
  (imageTypes as readonly string[]).includes(type);

/** The `file` field of a multipart upload, checked to be a photo of a sensible size. */
export const readPhoto = async (request: Request): Promise<Blob & { type: string }> => {
  const form = await request.formData().catch(() => null);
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
  return file;
};

/**
 * Stores a profile photo and returns its public /v1/media path. A new key each time, so the
 * year-long cache never shows an old face. The previous photo, if any, is removed.
 */
export const storeProfilePhoto = async (
  env: Env,
  tenantId: string,
  file: Blob & { type: string },
  previous: string | null,
): Promise<string> => {
  const type = file.type as (typeof imageTypes)[number];
  const key = `${tenantId}/people/${newId()}.${extension[type]}`;
  await env.MEDIA.put(key, await file.arrayBuffer(), { metadata: { contentType: type } });
  await removeProfilePhoto(env, tenantId, previous);
  return `/v1/media/${key}`;
};

/** Deletes a stored profile photo by its path. Only touches this business's own photos. */
export const removeProfilePhoto = async (
  env: Env,
  tenantId: string,
  path: string | null,
): Promise<void> => {
  const prefix = `/v1/media/${tenantId}/people/`;
  if (path?.startsWith(prefix)) {
    await env.MEDIA.delete(path.slice('/v1/media/'.length)).catch(() => undefined);
  }
};
