import { SignJWT, jwtVerify } from 'jose';
import type { Request } from 'express';
import { config } from '../../platform/config.ts';
import { ImageTooLarge, NotFound, ValidationFailed } from '../../platform/errors.ts';

/**
 * File handling for the HTTP channel: the ID-image upload and the signed,
 * expiring links admins use to view one.
 */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // contract: 2 MB hard limit

/**
 * Parse a `multipart/form-data` body that `express.raw` collected.
 *
 * Uses the platform's own parser (`Request.formData()`), so no multipart
 * dependency is added to the backend.
 */
export async function parseMultipart(req: Request): Promise<FormData> {
  const type = req.headers['content-type'] ?? '';
  if (!type.startsWith('multipart/form-data') || !Buffer.isBuffer(req.body)) {
    throw new ValidationFailed('Send the form as multipart/form-data.', 'image');
  }
  try {
    return await new globalThis.Request('http://upload.local/', {
      method: 'POST',
      headers: { 'content-type': type },
      body: req.body,
    }).formData();
  } catch {
    throw new ValidationFailed('That form could not be read. Try again.', 'image');
  }
}

/** The uploaded ID photo: JPEG only, checked by its bytes rather than its claimed type. */
export async function readIdImage(form: FormData): Promise<Buffer> {
  const file = form.get('image');
  if (!file || typeof file === 'string') throw new ValidationFailed('Add a photo of the ID.', 'image');
  if (file.size > MAX_IMAGE_BYTES) throw new ImageTooLarge();
  const bytes = Buffer.from(await file.arrayBuffer());
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg) throw new ValidationFailed('The photo must be a JPEG.', 'image');
  return bytes;
}

function key(): Uint8Array {
  // A separate secret from the auth tokens, so a file link can never pass as a sign-in token.
  return new TextEncoder().encode(`file-links:${config().STORAGE_SECRET}`);
}

/** A link that serves one object for a few minutes, usable in an <img> without a bearer token. */
export async function signFileLink(objectKey: string): Promise<{ token: string; expiresAt: Date }> {
  const ttl = config().FILE_URL_TTL_SECONDS;
  const token = await new SignJWT({ typ: 'file', k: objectKey })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`)
    .sign(key());
  return { token, expiresAt: new Date(Date.now() + ttl * 1000) };
}

export async function verifyFileLink(token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    if (payload.typ !== 'file' || typeof payload.k !== 'string') throw new Error('wrong token');
    return payload.k;
  } catch {
    // Expired and forged links look the same to the caller.
    throw new NotFound('That link has expired. Open the image again from the queue.');
  }
}
