import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(8080),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  GEMINI_API_KEY: z.string().min(1, 'GEMINI_API_KEY is required (https://aistudio.google.com/apikey)'),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  GEMINI_CHAT_THINKING: z.enum(['minimal', 'low', 'medium', 'high']).default('low'),
  GEMINI_REPORT_THINKING: z.enum(['minimal', 'low', 'medium', 'high']).default('medium'),

  SUPABASE_URL: z.string().url('SUPABASE_URL must look like https://xxxx.supabase.co'),
  // Server-only. A "secret" key (sb_secret_…) or the legacy service_role key. Never put this in the frontend.
  SUPABASE_SECRET_KEY: z.string().min(20, 'SUPABASE_SECRET_KEY is required (Project Settings → API Keys)'),
  SUPABASE_STORAGE_BUCKET: z.string().default('reports'),

  EMERGENCY_NUMBER: z.string().default('112'),
  CRISIS_HELPLINE_TEXT: z.string().default('In India you can also call Tele-MANAS at 14416.'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(8),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  • ${i.path.join('.')}: ${/received undefined/.test(i.message) ? 'is missing. Locally: add it to server/.env. On Render: Dashboard → your service → Environment' : i.message}`)
    .join('\n');
  console.error(`\nInvalid environment configuration:\n${issues}\n\nLocal setup: copy server/.env.example to server/.env and fill it in.\nDeployed: set the same variables in your host's Environment settings, then redeploy.\n`);
  process.exit(1);
}

export const config = parsed.data;
export const corsOrigins = config.CORS_ORIGINS.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
