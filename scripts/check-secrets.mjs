#!/usr/bin/env node
/**
 * Blocks commits that contain secrets.
 *   node scripts/check-secrets.mjs            → checks STAGED files (used by the pre-commit hook)
 *   node scripts/check-secrets.mjs --all      → checks every git-tracked file (npm run check:secrets)
 *
 * It exists because real keys were once committed inside ".env.example". Deleting a file in a later
 * commit does NOT remove it from git history, so the only safe fix is to stop it before it is committed.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

const all = process.argv.includes('--all');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// 1) Files that must never be committed
const FORBIDDEN_NAME = /(^|\/)\.env(\.[^/]+)?$|(^|\/)service-account[^/]*\.json$|\.pem$|\.key$/i;
const TEMPLATE_NAME = /(^|\/)\.env\.(example|sample|template)$/i;

// 2) Key shapes that are secrets. Test fixtures (containing "test"/"example"/…) are allowed.
const PATTERNS = [
  { name: 'Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{25,}/g },
  { name: 'Google / Gemini API key', re: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'Google API key (AQ.…)', re: /\bAQ\.[A-Za-z0-9_-]{30,}/g },
  { name: 'JWT (Supabase service_role/anon token)', re: /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/g },
  { name: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
];
const PLACEHOLDER = /test|example|placeholder|your[-_]|xxxx|dummy|fake|changeme/i;

// 3) In *.env.example templates, secret-looking variables must be EMPTY
const SECRETISH_VAR = /(KEY|SECRET|TOKEN|PASSWORD|PRIVATE)/i;
const BLANK_OK_VARS = /^(SUPABASE_STORAGE_BUCKET)$/;

function list() {
  if (all) return git('ls-files', '-z').split('\0').filter(Boolean);
  return git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
}
function content(path) {
  try {
    if (all) return existsSync(path) ? readFileSync(path, 'utf8') : '';
    return git('show', `:${path}`); // exactly what will be committed
  } catch {
    return '';
  }
}

const problems = [];
for (const path of list()) {
  if (FORBIDDEN_NAME.test(path) && !TEMPLATE_NAME.test(path)) {
    problems.push(`${path}\n      → this file holds secrets and must never be committed. Unstage it:  git rm --cached "${path}"`);
    continue;
  }
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|zip|pdf)$/i.test(path) || /(^|\/)package-lock\.json$/.test(path)) continue;
  const text = content(path);
  if (!text || text.includes('\0')) continue;

  for (const { name, re } of PATTERNS) {
    for (const m of text.matchAll(re)) {
      if (PLACEHOLDER.test(m[0])) continue;
      const line = text.slice(0, m.index).split('\n').length;
      problems.push(`${path}:${line}\n      → looks like a real ${name} (${m[0].slice(0, 6)}…). Remove it and rotate that key.`);
    }
  }

  if (TEMPLATE_NAME.test(path)) {
    text.split(/\r?\n/).forEach((l, i) => {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/.exec(l);
      if (m && SECRETISH_VAR.test(m[1]) && !BLANK_OK_VARS.test(m[1]) && m[2].replace(/['"]/g, '') !== '') {
        problems.push(`${path}:${i + 1}\n      → ${m[1]} has a value. Template files must be BLANK; real values belong in the untracked .env.`);
      }
    });
  }
}

if (problems.length) {
  console.error('\n✘ Commit blocked: possible secrets found\n');
  for (const p of problems) console.error(`  • ${p}\n`);
  console.error('Fix the items above, then commit again. (If a real key was already pushed anywhere, treat it as leaked and rotate it.)\n');
  process.exit(1);
}
console.log(all ? '✔ No secrets found in tracked files.' : '✔ Secret check passed.');
