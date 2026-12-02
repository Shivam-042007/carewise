import { randomUUID } from 'node:crypto';
import { supabase } from '../supabase.js';
import { HttpError } from './http.js';
import type { Profile, ReportAnalysis } from '../schemas.js';

// ── Types shared with the routes ──────────────────────────────────────────────────────────
export interface LastDiagnosisDoc {
  label: string;
  notes: string;
  source: 'gemini' | 'user';
  basis?: 'stated_in_document' | 'ai_suggestion';
  reportId?: string;
  updatedAt: number;
}

export interface UserDoc {
  displayName: string;
  email: string | null;
  createdAt: number;
  updatedAt: number;
  profile: Partial<Profile>;
  lastDiagnosis: LastDiagnosisDoc | null;
}

export interface ConversationDoc {
  id: string;
  title: string;
  preview: string;
  createdAt: number;
  updatedAt: number;
}

export interface MessageDoc {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  redFlag: { level: 'emergency' | 'crisis' } | null;
  reportId: string | null;
}

export interface NewMessage {
  conversationId: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt?: number;
  redFlag?: 'emergency' | 'crisis' | null;
  reportId?: string | null;
}

export interface ReportRow {
  id: string;
  note: string;
  analysis: ReportAnalysis;
  imagePath: string | null;
  mimeType: string | null;
  conversationId: string | null;
  createdAt: number;
}

export const DEFAULT_TITLE = 'New conversation';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

// ── Error handling: turn Supabase errors into actionable messages ─────────────────────────
interface PgError {
  message: string;
  code?: string;
}

function fail(error: PgError, what: string): never {
  console.error(`[db] ${what}: ${error.code ?? ''} ${error.message}`);
  const text = `${error.code ?? ''} ${error.message}`;
  if (/PGRST205|42P01|schema cache|does not exist/i.test(text)) {
    throw new HttpError(500, 'The database tables are missing. Run supabase/schema.sql in the Supabase SQL editor.', 'db_not_ready');
  }
  if (/invalid api key|PGRST30\d|JWT/i.test(text)) {
    throw new HttpError(500, 'The server could not sign in to Supabase. Check SUPABASE_URL and SUPABASE_SECRET_KEY.', 'db_auth');
  }
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|network/i.test(text)) {
    throw new HttpError(503, 'Could not reach the database. Please try again.', 'db_unreachable');
  }
  throw new HttpError(500, 'Database error. Please try again.', 'db_error');
}

function ok<T>(res: { data: T | null; error: PgError | null }, what: string): T | null {
  if (res.error) fail(res.error, what);
  return res.data;
}

const ms = (iso: string) => Date.parse(iso);
const iso = (t?: number) => new Date(t ?? Date.now()).toISOString();

// ── Profiles ──────────────────────────────────────────────────────────────────────────────
interface ProfileRow {
  id: string;
  display_name: string;
  email: string | null;
  date_of_birth: string | null;
  sex: Profile['sex'];
  height_cm: number | null;
  weight_kg: number | null;
  blood_group: Profile['bloodGroup'];
  allergies: string[] | null;
  conditions: string[] | null;
  last_diagnosis: LastDiagnosisDoc | null;
  created_at: string;
  updated_at: string;
}

const toUser = (r: ProfileRow): UserDoc => ({
  displayName: r.display_name,
  email: r.email,
  createdAt: ms(r.created_at),
  updatedAt: ms(r.updated_at),
  profile: {
    dateOfBirth: r.date_of_birth,
    sex: r.sex,
    heightCm: r.height_cm === null ? null : Number(r.height_cm),
    weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
    bloodGroup: r.blood_group,
    allergies: r.allergies ?? [],
    conditions: r.conditions ?? [],
  },
  lastDiagnosis: r.last_diagnosis,
});

/** Returns the user's profile row, creating it on first sign-in. */
export async function getOrCreateUser(user: { uid: string; email?: string; name?: string }): Promise<UserDoc> {
  const select = async () =>
    ok(await supabase.from('profiles').select('*').eq('id', user.uid).maybeSingle(), 'select profile') as ProfileRow | null;

  let row = await select();
  if (!row) {
    ok(
      await supabase.from('profiles').upsert(
        { id: user.uid, display_name: user.name?.trim() || user.email?.split('@')[0] || 'Friend', email: user.email ?? null },
        { onConflict: 'id', ignoreDuplicates: true },
      ),
      'create profile',
    );
    row = await select();
  }
  if (!row) throw new HttpError(500, 'Could not load your profile.', 'db_error');
  return toUser(row);
}

export async function updateProfile(uid: string, p: Profile) {
  ok(
    await supabase
      .from('profiles')
      .update({
        date_of_birth: p.dateOfBirth ?? null,
        sex: p.sex ?? null,
        height_cm: p.heightCm ?? null,
        weight_kg: p.weightKg ?? null,
        blood_group: p.bloodGroup ?? null,
        allergies: p.allergies,
        conditions: p.conditions,
        updated_at: iso(),
      })
      .eq('id', uid),
    'update profile',
  );
}

export async function updateName(uid: string, displayName: string) {
  ok(await supabase.from('profiles').update({ display_name: displayName, updated_at: iso() }).eq('id', uid), 'update name');
}

export async function setLastDiagnosis(uid: string, diagnosis: LastDiagnosisDoc | null) {
  ok(await supabase.from('profiles').update({ last_diagnosis: diagnosis, updated_at: iso() }).eq('id', uid), 'set diagnosis');
}

// ── Conversations & messages ──────────────────────────────────────────────────────────────
interface ConversationRow {
  id: string;
  title: string;
  preview: string;
  created_at: string;
  updated_at: string;
}
const toConversation = (r: ConversationRow): ConversationDoc => ({
  id: r.id,
  title: r.title,
  preview: r.preview,
  createdAt: ms(r.created_at),
  updatedAt: ms(r.updated_at),
});

export async function listConversations(uid: string): Promise<ConversationDoc[]> {
  const rows = ok(
    await supabase.from('conversations').select('*').eq('user_id', uid).order('updated_at', { ascending: false }).limit(50),
    'list conversations',
  ) as ConversationRow[] | null;
  return (rows ?? []).map(toConversation);
}

export async function createConversation(uid: string, title = DEFAULT_TITLE): Promise<ConversationDoc> {
  const row = ok(
    await supabase.from('conversations').insert({ user_id: uid, title }).select('*').single(),
    'create conversation',
  ) as unknown as ConversationRow;
  return toConversation(row);
}

export async function getConversation(uid: string, id: string): Promise<ConversationDoc | null> {
  if (!isUuid(id)) return null;
  const row = ok(
    await supabase.from('conversations').select('*').eq('id', id).eq('user_id', uid).maybeSingle(),
    'get conversation',
  ) as ConversationRow | null;
  return row ? toConversation(row) : null;
}

export async function updateConversation(uid: string, id: string, patch: { title?: string; preview?: string; touchedAt?: number }) {
  ok(
    await supabase
      .from('conversations')
      .update({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.preview !== undefined ? { preview: patch.preview } : {}),
        updated_at: iso(patch.touchedAt),
      })
      .eq('id', id)
      .eq('user_id', uid),
    'update conversation',
  );
}

export async function deleteConversation(uid: string, id: string) {
  ok(await supabase.from('conversations').delete().eq('id', id).eq('user_id', uid), 'delete conversation');
}

interface MessageRow {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  red_flag: 'emergency' | 'crisis' | null;
  report_id: string | null;
  created_at: string;
}
const toMessage = (r: MessageRow): MessageDoc => ({
  id: r.id,
  role: r.role,
  text: r.text,
  createdAt: ms(r.created_at),
  redFlag: r.red_flag ? { level: r.red_flag } : null,
  reportId: r.report_id,
});

export async function listMessages(uid: string, conversationId: string, limit = 500): Promise<MessageDoc[]> {
  const rows = ok(
    await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('user_id', uid)
      .order('created_at', { ascending: true })
      .limit(limit),
    'list messages',
  ) as MessageRow[] | null;
  return (rows ?? []).map(toMessage);
}

/** The most recent `limit` messages, returned oldest-first (used as Gemini context). */
export async function recentMessages(uid: string, conversationId: string, limit: number): Promise<MessageDoc[]> {
  const rows = ok(
    await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .limit(limit),
    'recent messages',
  ) as MessageRow[] | null;
  return (rows ?? []).map(toMessage).reverse();
}

/** Inserts messages in one atomic request; returns them in the order given. */
export async function addMessages(uid: string, msgs: NewMessage[]): Promise<MessageDoc[]> {
  const rows = ok(
    await supabase
      .from('messages')
      .insert(
        msgs.map((m) => ({
          conversation_id: m.conversationId,
          user_id: uid,
          role: m.role,
          text: m.text,
          red_flag: m.redFlag ?? null,
          report_id: m.reportId ?? null,
          ...(m.createdAt ? { created_at: iso(m.createdAt) } : {}),
        })),
      )
      .select('*'),
    'add messages',
  ) as MessageRow[] | null;
  const byOrder = (rows ?? []).map(toMessage);
  // PostgREST returns rows in insertion order; sort by time as a safeguard.
  return byOrder.sort((a, b) => a.createdAt - b.createdAt);
}

// ── Reports ───────────────────────────────────────────────────────────────────────────────
interface DbReport {
  id: string;
  note: string;
  analysis: ReportAnalysis;
  image_path: string | null;
  mime_type: string | null;
  conversation_id: string | null;
  created_at: string;
}
const toReport = (r: DbReport): ReportRow => ({
  id: r.id,
  note: r.note,
  analysis: r.analysis,
  imagePath: r.image_path,
  mimeType: r.mime_type,
  conversationId: r.conversation_id,
  createdAt: ms(r.created_at),
});

export const newId = () => randomUUID();

export async function insertReport(
  uid: string,
  r: { id: string; note: string; analysis: ReportAnalysis; imagePath: string; mimeType: string; conversationId: string | null; createdAt: number },
) {
  ok(
    await supabase.from('reports').insert({
      id: r.id,
      user_id: uid,
      note: r.note,
      analysis: r.analysis,
      image_path: r.imagePath,
      mime_type: r.mimeType,
      conversation_id: r.conversationId,
      created_at: iso(r.createdAt),
    }),
    'insert report',
  );
}

export async function listReports(uid: string): Promise<ReportRow[]> {
  const rows = ok(
    await supabase.from('reports').select('*').eq('user_id', uid).order('created_at', { ascending: false }).limit(100),
    'list reports',
  ) as DbReport[] | null;
  return (rows ?? []).map(toReport);
}

export async function getReport(uid: string, id: string): Promise<ReportRow | null> {
  if (!isUuid(id)) return null;
  const row = ok(
    await supabase.from('reports').select('*').eq('id', id).eq('user_id', uid).maybeSingle(),
    'get report',
  ) as DbReport | null;
  return row ? toReport(row) : null;
}

/** Deletes the row and returns the stored image path (so the caller can delete the file). */
export async function deleteReport(uid: string, id: string): Promise<string | null> {
  const rows = ok(
    await supabase.from('reports').delete().eq('id', id).eq('user_id', uid).select('image_path'),
    'delete report',
  ) as Array<{ image_path: string | null }> | null;
  return rows?.[0]?.image_path ?? null;
}

export async function allImagePaths(uid: string): Promise<string[]> {
  const rows = ok(
    await supabase.from('reports').select('image_path').eq('user_id', uid).limit(10000),
    'list image paths',
  ) as Array<{ image_path: string | null }> | null;
  return (rows ?? []).map((r) => r.image_path).filter((p): p is string => Boolean(p));
}

/** Deletes the auth user; every table above cascades from auth.users, so all their data goes too. */
export async function deleteAuthUser(uid: string) {
  const { error } = await supabase.auth.admin.deleteUser(uid);
  if (error) {
    console.error('[auth] deleteUser failed:', error.message);
    throw new HttpError(500, 'Could not delete the account. Please try again.', 'delete_failed');
  }
}
