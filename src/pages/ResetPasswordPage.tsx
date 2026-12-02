import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { Logo } from '../components/Brand';
import { authErrorMessage, useAuth } from '../auth/AuthContext';

/** Landing page for the link in the "reset your password" email (Supabase signs the user in for it). */
export default function ResetPasswordPage() {
  const { user, loading, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    setError('');
    try {
      await updatePassword(password);
      setDone(true);
      setTimeout(() => navigate('/chat', { replace: true }), 1200);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="reset-page">
      <div className="reset-card profile-card">
        <Logo />
        {loading ? (
          <div className="auth-loading" role="status" aria-label="Loading"><span className="typing-dots"><i /><i /><i /></span></div>
        ) : !user ? (
          <>
            <h1>This link has expired</h1>
            <p>Password reset links work once and expire after a while. Request a new one from the sign-in page.</p>
            <Link className="button button-primary" to="/sign-in">Back to sign in</Link>
          </>
        ) : done ? (
          <>
            <h1>Password updated</h1>
            <p>Taking you to Carewise…</p>
          </>
        ) : (
          <form className="profile-form" onSubmit={submit}>
            <h1>Choose a new password</h1>
            <p>Signed in as {user.email}.</p>
            <label className="field-label">New password<div className="input-wrap"><LockKeyhole size={17} /><input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div></label>
            <label className="field-label">Confirm new password<div className="input-wrap"><LockKeyhole size={17} /><input required minLength={8} type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></div></label>
            {error && <p className="auth-feedback" role="alert">{error}</p>}
            <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Update password'}</button>
          </form>
        )}
      </div>
    </main>
  );
}
