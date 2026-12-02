import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';
import { setRememberMe, supabase, supabaseConfigured } from '../lib/supabase';

export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signUp: (name: string, email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signIn: (email: string, password: string, remember: boolean) => Promise<void>;
  resendConfirmation: (email: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const toUser = (u: User | undefined | null): AuthUser | null =>
  u
    ? {
        id: u.id,
        email: u.email ?? null,
        displayName: ((u.user_metadata?.display_name as string | undefined) || u.email?.split('@')[0] || 'Friend').trim(),
      }
    : null;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Fires INITIAL_SESSION immediately, then on every sign-in / sign-out / token refresh.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    user: toUser(session?.user),
    loading,
    async signUp(name, email, password) {
      setRememberMe(true);
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim() }, emailRedirectTo: `${window.location.origin}/sign-in` },
      });
      if (error) throw error;
      // For an address that is already registered, Supabase answers with a user that has no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw Object.assign(new Error('User already registered'), { code: 'user_already_exists' });
      }
      return { needsConfirmation: !data.session };
    },
    async signIn(email, password, remember) {
      setRememberMe(remember);
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async resendConfirmation(email) {
      const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/sign-in` } });
      if (error) throw error;
    },
    async resetPassword(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
      if (error) throw error;
    },
    async updatePassword(password) {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    },
    async signOut() {
      await supabase.auth.signOut();
    },
  }), [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Friendly messages for the Supabase auth errors people actually hit. */
export function authErrorMessage(err: unknown): string {
  if (!supabaseConfigured) {
    return 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env, then restart the dev server.';
  }
  const e = err as { code?: string; message?: string; status?: number; name?: string };
  const msg = (e?.message ?? '').toLowerCase();
  switch (e?.code) {
    case 'invalid_credentials':
      return 'That email and password do not match. Please try again.';
    case 'email_not_confirmed':
      return 'Please confirm your email first. We sent you a link when you signed up.';
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Try signing in instead.';
    case 'weak_password':
      return 'Please choose a stronger password (at least 8 characters, with a mix of letters and numbers).';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'That email address does not look right.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'signup_disabled':
      return 'Sign-ups are currently turned off for this app.';
    case 'same_password':
      return 'Please choose a password you have not used before.';
    case 'session_not_found':
    case 'refresh_token_not_found':
      return 'Your session has expired. Please sign in again.';
  }
  if (e?.name === 'AuthRetryableFetchError' || /failed to fetch|network|fetch failed/.test(msg)) {
    return 'Could not reach the sign-in service. Check your internet connection and the Supabase URL in .env.';
  }
  if (/invalid api key|apikey/.test(msg)) {
    return 'The Supabase key in .env is not valid. Copy the publishable key again from Project Settings → API Keys.';
  }
  if (/invalid login credentials/.test(msg)) return 'That email and password do not match. Please try again.';
  if (/not confirmed/.test(msg)) return 'Please confirm your email first. We sent you a link when you signed up.';
  if (/already registered/.test(msg)) return 'An account with this email already exists. Try signing in instead.';
  return 'Something went wrong. Please try again.';
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="auth-loading" role="status" aria-label="Loading"><span className="typing-dots"><i /><i /><i /></span></div>;
  if (!user) return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}
