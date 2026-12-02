import { config } from '../config.js';
import { supabase } from '../supabase.js';
import { HttpError } from './http.js';
import type { StoredImage } from './imageNormalize.js';

/** Report photos live in a PRIVATE Supabase Storage bucket and are only served through the API. */
const bucket = () => supabase.storage.from(config.SUPABASE_STORAGE_BUCKET);

export interface ImageStore {
  save(uid: string, reportId: string, img: StoredImage): Promise<string>;
  load(path: string): Promise<StoredImage | null>;
  remove(paths: string[]): Promise<void>;
}

export const imageStore: ImageStore = {
  async save(uid, reportId, img) {
    const path = `${uid}/${reportId}.jpg`;
    const { error } = await bucket().upload(path, img.buffer, { contentType: img.mimeType, upsert: true });
    if (error) {
      console.error('[storage] upload failed:', error.message);
      const missing = /bucket not found|not found/i.test(error.message);
      throw new HttpError(
        500,
        missing
          ? `The "${config.SUPABASE_STORAGE_BUCKET}" storage bucket is missing. Run supabase/schema.sql in the Supabase SQL editor.`
          : 'Could not store the image. Please try again.',
        'storage_error',
      );
    }
    return path;
  },

  async load(path) {
    const { data, error } = await bucket().download(path);
    if (error || !data) return null;
    return { buffer: Buffer.from(await data.arrayBuffer()), mimeType: 'image/jpeg' };
  },

  async remove(paths) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await bucket().remove(paths.slice(i, i + 100));
      if (error) console.error('[storage] remove failed:', error.message);
    }
  },
};
