import type { NextFunction, Request, Response } from 'express';
import { supabase } from '../supabase.js';

/** Verifies the Supabase access token sent as `Authorization: Bearer <access_token>`. */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthenticated', message: 'Please sign in.' });
  }
  const token = header.slice(7).trim();
  try {
    // Verifies the signature (locally for asymmetric keys, via the Auth server otherwise) and expiry.
    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims?.sub) {
      const unreachable = error && (error.name === 'AuthRetryableFetchError' || /fetch failed|network|ENOTFOUND|ECONNREFUSED/i.test(error.message));
      if (unreachable) {
        console.error('[auth] could not reach Supabase Auth:', error.message);
        return res.status(503).json({ error: 'auth_unreachable', message: 'Could not reach the sign-in service. Please try again.' });
      }
      return res.status(401).json({ error: 'unauthenticated', message: 'Your session has expired. Please sign in again.' });
    }
    const c = data.claims as { sub: string; email?: string; role?: string; user_metadata?: { display_name?: string; full_name?: string; name?: string } };
    // The publishable key alone produces role "anon"; only real signed-in users may use the API.
    if (c.role && c.role !== 'authenticated') {
      return res.status(401).json({ error: 'unauthenticated', message: 'Please sign in.' });
    }
    req.user = { uid: c.sub, email: c.email, name: c.user_metadata?.display_name ?? c.user_metadata?.full_name ?? c.user_metadata?.name };
    next();
  } catch (err) {
    console.error('[auth] unexpected error:', err);
    res.status(503).json({ error: 'auth_unreachable', message: 'Could not reach the sign-in service. Please try again.' });
  }
}
