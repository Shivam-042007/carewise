import { z } from 'zod';

const tag = z.string().trim().min(1).max(80);
const optionalText = z.string().nullish().transform((v) => (v ? v : null)).catch(null);

export const profileSchema = z.object({
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .refine((d) => {
      const t = Date.parse(d);
      return !Number.isNaN(t) && t <= Date.now() && new Date(d).getFullYear() > 1900;
    }, 'Enter a valid date of birth')
    .nullable()
    .optional(),
  sex: z.enum(['female', 'male', 'other', 'prefer_not_to_say']).nullable().optional(),
  heightCm: z.number().min(30).max(260).nullable().optional(),
  weightKg: z.number().min(2).max(500).nullable().optional(),
  bloodGroup: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown']).nullable().optional(),
  allergies: z.array(tag).max(30).default([]),
  conditions: z.array(tag).max(30).default([]),
});
export type Profile = z.infer<typeof profileSchema>;

export const displayNameSchema = z.object({ displayName: z.string().trim().min(1).max(60) });

export const diagnosisSchema = z.object({
  label: z.string().trim().min(1).max(160),
  notes: z.string().trim().max(1000).optional().default(''),
});

export const messageBodySchema = z.object({
  text: z.string().trim().min(1, 'Write a message first').max(4000, 'That message is too long'),
});

export const renameSchema = z.object({ title: z.string().trim().min(1).max(80) });

/** Shape we ask Gemini to return for an uploaded report / prescription. Lenient on purpose. */
export const analysisSchema = z.object({
  documentType: z
    .enum(['lab_report', 'prescription', 'discharge_summary', 'imaging_report', 'other_medical', 'not_medical'])
    .catch('other_medical'),
  readable: z.boolean().catch(true),
  title: z.string().catch('Medical document').transform((s) => s.slice(0, 120)),
  summary: z.string().catch(''),
  findings: z
    .array(
      z.object({
        name: z.string(),
        value: optionalText,
        unit: optionalText,
        referenceRange: optionalText,
        status: z.enum(['normal', 'low', 'high', 'abnormal', 'unknown']).catch('unknown'),
        explanation: optionalText,
      }),
    )
    .catch([]),
  medicines: z
    .array(
      z.object({
        name: z.string(),
        strength: optionalText,
        dosage: optionalText,
        frequency: optionalText,
        duration: optionalText,
        purpose: optionalText,
        notes: optionalText,
      }),
    )
    .catch([]),
  diagnosis: z
    .object({
      label: z.string().nullish().transform((v) => (v ? v : null)),
      basis: z.enum(['stated_in_document', 'ai_suggestion']).catch('ai_suggestion'),
      rationale: optionalText,
    })
    .nullish()
    .transform((v) => v ?? null)
    .catch(null),
  warnings: z.array(z.string()).catch([]),
  questionsForDoctor: z.array(z.string()).catch([]),
  urgency: z.enum(['routine', 'soon', 'urgent']).catch('routine'),
});
export type ReportAnalysis = z.infer<typeof analysisSchema>;

/** Parses model output that should be JSON but may be wrapped in fences or chatter. */
export function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('No JSON object found');
  return JSON.parse(cleaned.slice(start, end + 1));
}
