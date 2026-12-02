import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// Accept either the new publishable key or the legacy anon key.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

export const supabaseConfigured = Boolean(url && key);

// "Keep me signed in" unchecked → keep the session in sessionStorage (cleared when the browser closes).
const FLAG = 'carewise-session-only';
const sessionOnly = () => {
  try { return localStorage.getItem(FLAG) === '1'; } catch { return false; }
};
export const setRememberMe = (remember: boolean) => {
  try { localStorage.setItem(FLAG, remember ? '0' : '1'); } catch { /* storage unavailable */ }
};
const storage = {
  getItem: (k: string) => {
    try { return (sessionOnly() ? sessionStorage : localStorage).getItem(k); } catch { return null; }
  },
  setItem: (k: string, v: string) => {
    try {
      const [use, other] = sessionOnly() ? [sessionStorage, localStorage] : [localStorage, sessionStorage];
      use.setItem(k, v);
      other.removeItem(k);
    } catch { /* storage unavailable */ }
  },
  removeItem: (k: string) => {
    try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* storage unavailable */ }
  },
};

// The publishable key is designed to be public; real protection comes from the API verifying
// the user's token and from the database denying all direct access (see server/supabase/schema.sql).
// Placeholders keep the app loading (so it can show a helpful message) when .env is missing.
export const supabase = createClient(url ?? 'http://localhost:54321', key ?? 'missing-publishable-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage },
});
