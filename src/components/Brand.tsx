import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { HeartPulse, ShieldCheck } from 'lucide-react';

export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <Link className={`brand ${light ? 'brand-light' : ''} ${compact ? 'brand-compact' : ''}`} to="/" aria-label="Carewise home">
      <span className="brand-mark" aria-hidden="true"><HeartPulse size={19} strokeWidth={2.35} /></span>
      {!compact && <span className="brand-word">carewise<span className="brand-period">.</span></span>}
    </Link>
  );
}

export function Button({ children, className = '', variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode; variant?: 'primary' | 'outline' | 'ghost' }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

export function SafetyNote({ className = '' }: { className?: string }) {
  return (
    <div className={`safety-note ${className}`} role="note">
      <ShieldCheck size={17} strokeWidth={1.8} aria-hidden="true" />
      <span>Carewise shares general information. It isn’t a substitute for professional care or emergency services.</span>
    </div>
  );
}
