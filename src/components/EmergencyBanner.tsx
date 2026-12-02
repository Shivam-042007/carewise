import { PhoneCall, HeartHandshake } from 'lucide-react';
import type { SafetyLevel } from '../lib/api';

const NUMBER = (import.meta.env.VITE_EMERGENCY_NUMBER as string | undefined) ?? '112';
const CRISIS_TEXT = (import.meta.env.VITE_CRISIS_TEXT as string | undefined) ?? 'In India you can also call Tele-MANAS at 14416.';

/** Fixed (not AI-generated) safety message shown whenever a message mentions red-flag symptoms. */
export default function EmergencyBanner({ level }: { level: SafetyLevel }) {
  const crisis = level === 'crisis';
  return (
    <div className={`emergency-banner ${crisis ? 'is-crisis' : ''}`} role="alert">
      <span className="emergency-icon">{crisis ? <HeartHandshake size={18} /> : <PhoneCall size={18} />}</span>
      <div>
        <strong>{crisis ? 'You are not alone, and support is available' : 'These symptoms can be an emergency'}</strong>
        <p>
          {crisis
            ? `If you might act on these thoughts, call ${NUMBER} or reach someone you trust right now. ${CRISIS_TEXT}`
            : `If this is happening now, call ${NUMBER} or go to the nearest emergency department. Do not wait for an online assistant.`}
        </p>
      </div>
    </div>
  );
}
