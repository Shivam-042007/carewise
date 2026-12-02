/**
 * `npm run check`: verifies that this server can actually reach everything it depends on,
 * and tells you exactly what to fix if it can't.
 */
import 'dotenv/config';

const ok = (m: string) => console.log(`  \x1b[32m✔\x1b[0m ${m}`);
const bad = (m: string, hint?: string) => {
  console.log(`  \x1b[31m✘\x1b[0m ${m}`);
  if (hint) console.log(`      → ${hint}`);
  failed++;
};
let failed = 0;

console.log('\nCarewise server check\n');

const { config } = await import('./config.js'); // exits with a clear message if .env is incomplete
ok(`.env loaded (Supabase: ${new URL(config.SUPABASE_URL).host}, model: ${config.GEMINI_MODEL})`);

const { supabase } = await import('./supabase.js');

// 1. Database tables
for (const table of ['profiles', 'conversations', 'messages', 'reports']) {
  try {
    const { error } = await supabase.from(table).select('id', { count: 'exact', head: true });
    if (error) {
      const missing = /PGRST205|42P01|schema cache|does not exist/i.test(`${error.code} ${error.message}`);
      bad(
        `table "${table}": ${error.message}`,
        missing
          ? 'Run supabase/schema.sql in Supabase → SQL Editor → New query → Run.'
          : /api key|JWT/i.test(error.message)
            ? 'SUPABASE_SECRET_KEY is wrong. Copy it again from Project Settings → API Keys.'
            : 'Check SUPABASE_URL and SUPABASE_SECRET_KEY in server/.env.',
      );
    } else ok(`table "${table}" is reachable`);
  } catch (e) {
    bad(`table "${table}": ${(e as Error).message}`, 'Cannot reach Supabase. Check SUPABASE_URL (it must look like https://xxxx.supabase.co) and your internet connection.');
    break;
  }
}

// 2. Auth admin access (needed for account deletion and token checks)
try {
  const { error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (error) bad(`auth admin API: ${error.message}`, 'Use the SECRET key (sb_secret_… or legacy service_role) on the server, not the publishable/anon key.');
  else ok('auth admin API works with your secret key');
} catch (e) {
  bad(`auth admin API: ${(e as Error).message}`);
}

// 3. Storage bucket for report photos
try {
  const { data, error } = await supabase.storage.getBucket(config.SUPABASE_STORAGE_BUCKET);
  if (error || !data) bad(`storage bucket "${config.SUPABASE_STORAGE_BUCKET}": ${error?.message ?? 'not found'}`, 'Run supabase/schema.sql (it creates the private bucket), or create a private bucket with that name in Storage.');
  else if (data.public) bad(`storage bucket "${data.name}" is PUBLIC`, 'Make it private: Storage → bucket → Edit → turn off "Public bucket". Health photos must not be public.');
  else ok(`storage bucket "${data.name}" exists and is private`);
} catch (e) {
  bad(`storage: ${(e as Error).message}`);
}

// 4. Gemini
try {
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });
  const res = await ai.interactions.create({
    model: config.GEMINI_MODEL,
    input: 'Reply with the single word OK.',
    store: false,
    generation_config: { thinking_level: 'minimal', max_output_tokens: 256 },
  });
  const text = (res.output_text ?? '').trim();
  if (text) ok(`Gemini (${config.GEMINI_MODEL}) replied: "${text.slice(0, 40)}"`);
  else bad(`Gemini (${config.GEMINI_MODEL}) returned an empty reply`, 'Try again; if it persists check GEMINI_MODEL at https://ai.google.dev/gemini-api/docs/models');
} catch (e) {
  const msg = (e as Error).message ?? String(e);
  bad(
    `Gemini: ${msg.slice(0, 160)}`,
    /API key|API_KEY|403|401/i.test(msg)
      ? 'GEMINI_API_KEY is invalid or not enabled. Create one at https://aistudio.google.com/apikey'
      : /not found|404/i.test(msg)
        ? 'That model name is not available to your key. Check GEMINI_MODEL.'
        : 'See the message above; rate limits (429) clear after a minute.',
  );
}

console.log(failed ? `\n${failed} problem(s) found. Fix the items marked ✘ and run this again.\n` : '\nAll good. Start the API with: npm run dev\n');
process.exit(failed ? 1 : 0);
