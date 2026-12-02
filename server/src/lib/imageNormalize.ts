import sharp from 'sharp';
import { HttpError } from './http.js';

export interface StoredImage {
  buffer: Buffer;
  mimeType: string;
}

const ALLOWED = new Set(['jpeg', 'png', 'webp']);
const MAX_BYTES = 1.5 * 1024 * 1024;

/**
 * Validates that the upload really is an image (not just labelled as one), fixes phone
 * rotation, strips metadata (EXIF/GPS), and downsizes it to a JPEG that is fast to send to
 * Gemini and cheap to store.
 */
export async function normalizeImage(input: Buffer): Promise<StoredImage> {
  let format: string | undefined;
  try {
    format = (await sharp(input).metadata()).format;
  } catch {
    throw new HttpError(415, 'That file does not look like a photo. Please upload a JPG, PNG or WebP image.', 'unsupported_image');
  }
  if (!format || !ALLOWED.has(format)) {
    throw new HttpError(415, 'Please upload a JPG, PNG or WebP image.', 'unsupported_image');
  }

  let side = 2000;
  let quality = 84;
  let out = Buffer.alloc(0);
  for (let i = 0; i < 6; i++) {
    out = await sharp(input) // .rotate() applies EXIF orientation; metadata is dropped by default
      .rotate()
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer();
    if (out.length <= MAX_BYTES) break;
    side = Math.max(900, side - 300);
    quality = Math.max(55, quality - 8);
  }
  if (out.length > MAX_BYTES) throw new HttpError(413, 'That image is too detailed to store. Try a smaller photo.', 'image_too_large');
  return { buffer: out, mimeType: 'image/jpeg' };
}
