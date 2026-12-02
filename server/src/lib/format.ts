import type { ReportAnalysis } from '../schemas.js';

const bits = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(' ');

/** Turns a structured analysis into the chat message the user reads (markdown). */
export function formatAnalysisMessage(a: ReportAnalysis): string {
  const out: string[] = [];

  if (a.urgency === 'urgent') {
    out.push('**Some details in this document may need same-day medical attention. Please contact your doctor or emergency services promptly.**');
  }
  out.push(`**${a.title}**\n${a.summary}`.trim());

  if (a.diagnosis?.label) {
    const basis =
      a.diagnosis.basis === 'stated_in_document'
        ? 'stated in the document'
        : 'AI-suggested, please confirm with your doctor';
    out.push(`**Diagnosis:** ${a.diagnosis.label} (${basis})${a.diagnosis.rationale ? `\n${a.diagnosis.rationale}` : ''}`);
  }

  const notable = a.findings.filter((f) => f.status !== 'normal' && f.status !== 'unknown');
  const shown = notable.length ? notable : a.findings;
  if (shown.length) {
    const lines = shown.slice(0, 10).map((f) => {
      const val = bits(f.value, f.unit);
      const ref = f.referenceRange ? `(ref ${f.referenceRange})` : '';
      const status = f.status !== 'unknown' ? `: ${f.status}` : '';
      return `- ${bits(f.name, val ? `${val}` : '', ref)}${status}`;
    });
    out.push(`**${notable.length ? 'Results worth a look' : 'Results'}**\n${lines.join('\n')}`);
  }

  if (a.medicines.length) {
    const lines = a.medicines.slice(0, 12).map((m) => {
      const how = [m.dosage, m.frequency, m.duration].filter(Boolean).join(', ');
      return `- ${bits(m.name, m.strength)}${how ? ` — ${how}` : ''}${m.purpose ? ` (${m.purpose})` : ''}`;
    });
    out.push(`**Medicines**\n${lines.join('\n')}`);
  }

  if (a.warnings.length) out.push(`**Things to check**\n${a.warnings.slice(0, 8).map((w) => `- ${w}`).join('\n')}`);
  if (a.questionsForDoctor.length) {
    out.push(`**Questions to ask your doctor**\n${a.questionsForDoctor.slice(0, 5).map((q) => `- ${q}`).join('\n')}`);
  }

  out.push('Ask me if you would like any of this explained in more detail. This is an AI reading of your photo, not a medical diagnosis.');
  return out.join('\n\n');
}
