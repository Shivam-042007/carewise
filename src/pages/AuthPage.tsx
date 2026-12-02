import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, HeartPulse, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from '../components/Brand';
import { authErrorMessage, useAuth } from '../auth/AuthContext';

type AuthMode = 'sign-in' | 'sign-up';

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const isSignUp = mode === 'sign-up';
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedbackOk, setFeedbackOk] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const { user, loading, signUp, signIn, resendConfirmation, resetPassword } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const destination = (location.state as { from?: string } | null)?.from ?? '/chat';

  // Already signed in → go straight to the app.
  if (!loading && user) return <Navigate to={destination} replace />;

  const say = (text: string, good = false) => {
    setFeedback(text);
    setFeedbackOk(good);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    say('');
    setUnconfirmed(false);
    try {
      if (isSignUp) {
        const { needsConfirmation } = await signUp(name, email.trim(), password);
        if (needsConfirmation) {
          // Supabase is set to require email confirmation: the account exists but has no session yet.
          setPassword('');
          setUnconfirmed(true);
          say(`Almost there! We sent a confirmation link to ${email.trim()}. Open it, then sign in.`, true);
          return;
        }
      } else {
        await signIn(email.trim(), password, remember);
      }
      navigate(destination, { replace: true });
    } catch (error) {
      setUnconfirmed((error as { code?: string }).code === 'email_not_confirmed');
      say(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    try {
      await resendConfirmation(email.trim());
      say(`We sent a new confirmation link to ${email.trim()}.`, true);
    } catch (error) {
      say(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async () => {
    if (!email.trim()) { say('Enter your email address above first, then tap “Forgot password?”.'); return; }
    setBusy(true);
    try {
      await resetPassword(email.trim());
      // Same message whether or not the account exists, so emails can't be probed.
      say('If an account exists for that email, a password reset link is on its way.', true);
    } catch (error) {
      say(authErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-visual">
        <div className="auth-visual-top"><Logo light /><Link to="/" className="auth-back"><ArrowLeft size={16} /> Back to home</Link></div>
        <div className="auth-visual-content">
          <span className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> YOUR HEALTH, WITH MORE HEART</span>
          <h1>A softer place<br />to start <em>with care.</em></h1>
          <p>Make room for the questions on your mind. Take the next step at your own pace.</p>
          <div className="auth-quote-card"><span className="auth-quote-mark">“</span><p>It’s okay not to know exactly what to ask. That’s what we’re here for.</p><div className="auth-quote-foot"><span className="auth-quote-icon"><HeartPulse size={15} /></span> THE CAREWISE APPROACH</div></div>
        </div>
        <div className="auth-visual-decoration"><div className="auth-visual-ring ring-a" /><div className="auth-visual-ring ring-b" /><div className="auth-visual-flower">✳</div><div className="auth-visual-leaf"><svg viewBox="0 0 180 210" fill="none"><path d="M54 206C63 135 103 80 166 39M71 169C38 158 21 127 31 95C63 105 80 133 71 169ZM105 112C92 81 107 47 138 34C149 67 137 97 105 112Z" fill="#97AB8C" stroke="#CCD3BF" strokeWidth="2" strokeLinejoin="round"/><path d="M65 202C55 166 45 139 32 111M78 158C98 117 121 82 154 53" stroke="#63795D" strokeWidth="2" strokeLinecap="round"/></svg></div></div>
        <div className="auth-visual-foot"><ShieldCheck size={15} /> General health information only · Not medical advice</div>
      </section>

      <section className="auth-form-side">
        <div className="auth-mobile-brand"><Logo /></div>
        <div className="auth-form-wrap">
          <div className="auth-heading"><span className="eyebrow"><span className="eyebrow-dot" /> {isSignUp ? 'A THOUGHTFUL PLACE TO BEGIN' : 'GOOD TO HAVE YOU BACK'}</span><h2>{isSignUp ? 'Let’s get to know you.' : 'Welcome back.'}</h2><p>{isSignUp ? 'Create your account to start your private health space.' : 'Sign in to continue to Carewise.'}</p></div>
          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignUp && <label className="field-label">Your name<div className="input-wrap"><Sparkles size={17} /><input required autoComplete="name" type="text" placeholder="What should we call you?" value={name} onChange={(event) => setName(event.target.value)} /></div></label>}
            <label className="field-label">Email address<div className="input-wrap"><span className="input-at" aria-hidden="true">@</span><input required autoComplete="email" type="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></div></label>
            <label className="field-label">Password<div className="input-wrap"><LockKeyhole size={17} /><input required minLength={8} autoComplete={isSignUp ? 'new-password' : 'current-password'} type={showPassword ? 'text' : 'password'} placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>{isSignUp && <span className="field-hint">Use at least 8 characters.</span>}</label>
            {isSignUp && <label className="terms-check"><input type="checkbox" required /><span>I understand Carewise shares general information and is not a substitute for medical or emergency care.</span></label>}
            {!isSignUp && <div className="form-options"><label className="remember-check"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>Keep me signed in</span></label><button type="button" className="forgot-link" onClick={handleForgot} disabled={busy}>Forgot password?</button></div>}
            <button type="submit" className="button button-primary auth-submit" disabled={busy}>{busy ? 'One moment…' : isSignUp ? 'Create account' : 'Sign in to Carewise'} <ArrowRight size={17} /></button>
            {feedback && <p className={`auth-feedback ${feedbackOk ? 'is-success' : ''}`} role={feedbackOk ? 'status' : 'alert'}>{feedback}</p>}
            {unconfirmed && email.trim() && <button type="button" className="link-btn auth-resend" disabled={busy} onClick={handleResend}>Resend confirmation email</button>}
          </form>
          <div className="auth-switch">{isSignUp ? 'Already have an account?' : 'New to Carewise?'} <Link to={isSignUp ? '/sign-in' : '/sign-up'}>{isSignUp ? 'Sign in' : 'Create an account'}</Link></div>
          <p className="auth-privacy"><ShieldCheck size={15} /> Your details are sent over an encrypted connection and used only to run your account.</p>
        </div>
        <div className="auth-form-foot"><span>© 2025 Carewise</span><Link to="/">Care, with clarity <ArrowRight size={14} /></Link></div>
      </section>
    </main>
  );
}
