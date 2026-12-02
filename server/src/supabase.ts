import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

/**
 * Server-side Supabase client using the SECRET key. It bypasses Row Level Security, so every
 * query in lib/db.ts is explicitly scoped to the signed-in user's id.
 */
export const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
