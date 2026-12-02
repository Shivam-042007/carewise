import { config } from './config.js';

export type SafetyLevel = 'emergency' | 'crisis';
export interface SafetyFlag {
  level: SafetyLevel;
  title: string;
  message: string;
}

// Deliberately conservative: a false alarm shows a banner; a miss could cost more.
// English + common Hindi (Devanagari) and Hinglish phrasings.
const EMERGENCY: RegExp[] = [
  /chest (pain|pressure|tightness)|pain in (my )?chest/i,
  /heart attack/i,
  /(can'?t|cannot|unable to|struggling to|trouble|difficulty|hard to) breathe?|short(ness)? of breath|breathless/i,
  /\bstroke\b|face (is )?droop|slurred speech|sudden (weakness|numbness|confusion|vision loss)/i,
  /unconscious|unresponsive|passed out|\bfainted\b|\bseizure|convulsion/i,
  /(severe|heavy|uncontrolled|won'?t stop) bleeding/i,
  /(vomit(ing)?|cough(ing)?) (up )?blood|blood in (my )?(stool|vomit|urine)/i,
  /anaphyla|throat (is )?(closing|swelling)|swollen (tongue|throat)/i,
  /overdos|poison(ed|ing)?\b|swallowed (a lot of )?(pills|bleach|kerosene)/i,
  /worst headache|thunderclap/i,
  /seene (me|mein) (bahut )?dard|saans (nahi|lene mein|phool)/i,
  /सीने (में|मे) (तेज़ |तेज )?दर्द|सांस (लेने )?(में )?(तकलीफ|दिक्कत)|साँस (लेने )?(में )?(तकलीफ|दिक्कत)|बेहोश|दौरा पड़|खून की उल्टी|ज़हर|जहर खा/,
];

const CRISIS: RegExp[] = [
  /suicid|kill (myself|me)|end (my|it all)( life)?|want to die|don'?t want to (live|be alive)|self[- ]?harm|hurt myself/i,
  /आत्महत्या|मरना चाहता|मरना चाहती|जीना नहीं चाहता|जीना नहीं चाहती|खुद को (नुकसान|चोट)/,
  /\bmar(na)? jana chahta|khudkushi|aatmahatya/i,
];

export function detectRedFlag(text: string): SafetyFlag | null {
  if (CRISIS.some((r) => r.test(text))) {
    return {
      level: 'crisis',
      title: 'You are not alone, and support is available',
      message: `If you might act on these thoughts, please call ${config.EMERGENCY_NUMBER} (emergency) or reach someone you trust right now. ${config.CRISIS_HELPLINE_TEXT}`.trim(),
    };
  }
  if (EMERGENCY.some((r) => r.test(text))) {
    return {
      level: 'emergency',
      title: 'These symptoms can be an emergency',
      message: `If this is happening now, call ${config.EMERGENCY_NUMBER} or go to the nearest emergency department. Do not wait for an online assistant.`,
    };
  }
  return null;
}
