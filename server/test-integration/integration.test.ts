import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { after, before, beforeEach, describe, it, mock } from 'node:test';
import sharp from 'sharp';

/**
 * Real database layer against real Postgres + PostgREST (see run.sh).
 * Faked: Supabase Auth (token check + admin delete), Storage, and Gemini.
 */
const DB = process.env.IT_DB ?? 'carewise_it';
const SECRET = process.env.IT_JWT_SECRET!;
const PGRST = 'http://127.0.0.1:3101';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(payload: Record<string, unknown>) {
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, ...payload });
  return `${head}.${body}.${createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`;
}
function verify(token: string): Record<string, any> | null {
  const [h, p, s] = token.split('.');
  if (!h || !p || !s) return null;
  if (createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  return payload.exp * 1000 > Date.now() ? payload : null;
}
const psql = (sql: string) => execFileSync('psql', ['-h', '127.0.0.1', '-U', 'postgres', '-d', DB, '-tAc', sql], { encoding: 'utf8' }).trim();

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';
const tokenFor = (uid: string, email: string, name: string) => jwt({ sub: uid, email, role: 'authenticated', user_metadata: { display_name: name } });
const tokens: Record<string, string> = {
  alice: tokenFor(ALICE, 'alice@example.com', 'Alice'),
  bob: tokenFor(BOB, 'bob@example.com', 'Bob'),
};

// ── Fake Supabase gateway: /rest/v1 → real PostgREST; /auth/v1 minimal emulation ──────────
async function readBody(req: import('node:http').IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}
const gateway: Server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname.startsWith('/rest/v1/')) {
      const body = await readBody(req);
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (!['host', 'connection', 'content-length', 'accept-encoding'].includes(k) && typeof v === 'string') headers[k] = v;
      }
      const r = await fetch(PGRST + url.pathname.replace('/rest/v1', '') + url.search, {
        method: req.method,
        headers,
        body: ['GET', 'HEAD'].includes(req.method ?? 'GET') ? undefined : body,
      });
      const out: Record<string, string> = {};
      r.headers.forEach((v, k) => {
        if (!['content-encoding', 'transfer-encoding', 'content-length', 'connection'].includes(k)) out[k] = v;
      });
      res.writeHead(r.status, out).end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
      const payload = verify((req.headers.authorization ?? '').replace('Bearer ', ''));
      if (!payload) return void res.writeHead(401, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 401, msg: 'invalid JWT' }));
      return void res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({ id: payload.sub, aud: 'authenticated', role: 'authenticated', email: payload.email, user_metadata: payload.user_metadata ?? {}, app_metadata: {} }),
      );
    }
    const del = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (del && req.method === 'GET') {
      // the SDK looks the user up before deleting
      const email = psql(`select email from auth.users where id = '${del[1]}'`);
      if (!email) return void res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ code: 404, error_code: 'user_not_found', msg: 'User not found' }));
      return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ id: del[1], aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {} }));
    }
    if (del && req.method === 'DELETE') {
      psql(`delete from auth.users where id = '${del[1]}'`);
      return void res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    }
    res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ message: `gateway: no route ${req.method} ${url.pathname}` }));
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
});
await new Promise<void>((r) => gateway.listen(0, '127.0.0.1', () => r()));
const gatewayPort = (gateway.address() as { port: number }).port;

process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = 'test-key';
process.env.SUPABASE_URL = `http://127.0.0.1:${gatewayPort}`;
process.env.SUPABASE_SECRET_KEY = jwt({ role: 'service_role', iss: 'supabase' }); // acts like the service_role key

// ── Fakes for Gemini and Storage ───────────────────────────────────────────────────────────
const calls: { system: string; history: Array<{ role: string; text: string }> }[] = [];
let nextAnalysis: unknown;
let geminiFails = false;
const files = new Map<string, Buffer>();
const here = (f: string) => new URL(f, import.meta.url).href;

const { analysisSchema } = await import('../src/schemas.js');
const { HttpError } = await import('../src/lib/http.js');
mock.module(here('../src/gemini.ts'), {
  namedExports: {
    streamChat: async function* (opts: { system: string; history: Array<{ role: string; text: string }> }) {
      calls.push({ system: opts.system, history: opts.history });
      if (geminiFails) throw new HttpError(503, 'The assistant is busy right now.', 'ai_busy');
      yield 'Take ';
      yield 'rest and fluids.';
    },
    analyzeMedicalImage: async () => analysisSchema.parse(nextAnalysis),
  },
});
mock.module(here('../src/lib/imageStore.ts'), {
  namedExports: {
    imageStore: {
      save: async (uid: string, id: string, img: { buffer: Buffer }) => { const p = `${uid}/${id}.jpg`; files.set(p, img.buffer); return p; },
      load: async (p: string) => (files.has(p) ? { buffer: files.get(p)!, mimeType: 'image/jpeg' } : null),
      remove: async (paths: string[]) => { for (const p of paths) files.delete(p); },
    },
  },
});

const { app } = await import('../src/index.js');

const cbc = {
  documentType: 'lab_report', title: 'Complete blood count', summary: 'Hemoglobin is below range.', urgency: 'soon',
  findings: [{ name: 'Hemoglobin', value: '9.1', unit: 'g/dL', referenceRange: '12-15', status: 'low' }],
  diagnosis: { label: 'Possible iron-deficiency anemia', basis: 'ai_suggestion', rationale: 'Low Hb' },
};

let server: Server;
let base = '';
const api = (path: string, who: string | null, init: RequestInit = {}) =>
  fetch(base + path, {
    ...init,
    headers: { ...(who ? { Authorization: `Bearer ${tokens[who]}` } : {}), ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
  });
const json = (b: unknown) => JSON.stringify(b);
const get = async <T>(path: string, who: string) => (await (await api(path, who)).json()) as T;

async function sse(path: string, who: string, body: unknown) {
  const r = await api(path, who, { method: 'POST', body: json(body) });
  assert.equal(r.status, 200);
  const raw = await r.text();
  return raw.split('\n\n').filter(Boolean).map((block) => ({ event: /^event: (.*)$/m.exec(block)![1]!, data: JSON.parse(/^data: (.*)$/m.exec(block)![1]!) }));
}
const png = () => sharp({ create: { width: 640, height: 480, channels: 3, background: '#d9d4c7' } }).png().toBuffer();
const form = (buf: Buffer, extra: Record<string, string> = {}) => {
  const f = new FormData();
  f.append('image', new Blob([new Uint8Array(buf)], { type: 'image/png' }), 'report.png');
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
};

describe('Carewise API on real Postgres + PostgREST', () => {
  before(async () => {
    await new Promise<void>((r) => { server = app.listen(0, () => r()); });
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    await new Promise<void>((r) => gateway.close(() => r()));
  });
  beforeEach(() => {
    psql('truncate auth.users cascade');
    psql(`insert into auth.users (id, email) values ('${ALICE}', 'alice@example.com'), ('${BOB}', 'bob@example.com')`);
    calls.length = 0; files.clear(); geminiFails = false; nextAnalysis = cbc;
  });

  it('returns exactly the JSON shapes the frontend (src/lib/api.ts) expects', async () => {
    const has = (obj: object, keys: string[]) => keys.forEach((k) => assert.ok(k in obj, `missing "${k}" in ${JSON.stringify(Object.keys(obj))}`));
    const me = await get<Record<string, any>>('/api/me', 'alice');
    has(me, ['uid', 'displayName', 'email', 'profile', 'lastDiagnosis']);
    has(me.profile, ['dateOfBirth', 'sex', 'heightCm', 'weightKg', 'bloodGroup', 'allergies', 'conditions']);

    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as Record<string, any>;
    has(conv, ['id', 'title', 'preview', 'createdAt', 'updatedAt']);
    assert.equal(typeof conv.createdAt, 'number'); // epoch milliseconds, not an ISO string

    await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'hello' });
    const list = await get<{ conversations: Array<Record<string, any>> }>('/api/conversations', 'alice');
    has(list.conversations[0]!, ['id', 'title', 'preview', 'createdAt', 'updatedAt']);
    const full = await get<{ id: string; title: string; messages: Array<Record<string, any>> }>(`/api/conversations/${conv.id}`, 'alice');
    has(full, ['id', 'title', 'messages']);
    has(full.messages[0]!, ['id', 'role', 'text', 'createdAt', 'redFlag', 'reportId']);
    assert.equal(typeof full.messages[0]!.createdAt, 'number');

    const up = (await (await api('/api/reports', 'alice', { method: 'POST', body: form(await png()) })).json()) as Record<string, any>;
    has(up, ['report', 'conversationId', 'messages', 'lastDiagnosisUpdated']);
    has(up.report, ['id', 'createdAt', 'note', 'analysis', 'conversationId']);
    has(up.report.analysis, ['documentType', 'title', 'summary', 'findings', 'medicines', 'diagnosis', 'warnings', 'questionsForDoctor', 'urgency']);
    has(up.report.analysis.findings[0], ['name', 'value', 'unit', 'referenceRange', 'status', 'explanation']);
    const reports = await get<{ reports: Array<Record<string, any>> }>('/api/reports', 'alice');
    has(reports.reports[0]!, ['id', 'title', 'documentType', 'urgency', 'diagnosis', 'createdAt']);
    const detail = await get<Record<string, any>>(`/api/reports/${up.report.id}`, 'alice');
    has(detail, ['id', 'createdAt', 'note', 'analysis', 'conversationId']);
    const dx = await get<{ lastDiagnosis: Record<string, any> }>('/api/me', 'alice');
    has(dx.lastDiagnosis, ['label', 'notes', 'source', 'basis', 'reportId', 'updatedAt']);
  });

  it('rejects requests without a valid token', async () => {
    assert.equal((await api('/api/me', null)).status, 401);
    const forged = (await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${tokens.alice!.slice(0, -3)}abc` } })).status;
    assert.equal(forged, 401);
    const anon = jwt({ sub: ALICE, role: 'anon' });
    assert.equal((await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${anon}` } })).status, 401);
  });

  it('creates the profile row on first call, using the sign-up display name', async () => {
    const me = await get<{ displayName: string; email: string; lastDiagnosis: unknown; profile: { allergies: string[] } }>('/api/me', 'alice');
    assert.equal(me.displayName, 'Alice');
    assert.equal(me.email, 'alice@example.com');
    assert.equal(me.lastDiagnosis, null);
    assert.deepEqual(me.profile.allergies, []);
    assert.equal(psql(`select count(*) from public.profiles where id='${ALICE}'`), '1');
    await api('/api/me', 'alice'); // idempotent
    assert.equal(psql(`select count(*) from public.profiles where id='${ALICE}'`), '1');
  });

  it('saves and validates the health profile (numeric, date, arrays, enums round-trip)', async () => {
    const ok = await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ dateOfBirth: '2001-05-09', sex: 'male', heightCm: 172.5, weightKg: 64, bloodGroup: 'B+', allergies: ['Penicillin', 'Peanuts'], conditions: ['Asthma'] }) });
    assert.equal(ok.status, 200);
    const me = await get<{ profile: Record<string, unknown> }>('/api/me', 'alice');
    assert.deepEqual(me.profile, { dateOfBirth: '2001-05-09', sex: 'male', heightCm: 172.5, weightKg: 64, bloodGroup: 'B+', allergies: ['Penicillin', 'Peanuts'], conditions: ['Asthma'] });
    assert.equal((await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ heightCm: 9000 }) })).status, 400);
    // clearing optional fields works
    await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ dateOfBirth: null, heightCm: null, allergies: [], conditions: [] }) });
    const cleared = await get<{ profile: { heightCm: number | null; allergies: string[] } }>('/api/me', 'alice');
    assert.equal(cleared.profile.heightCm, null);
    assert.deepEqual(cleared.profile.allergies, []);
  });

  it('streams a reply, persists messages in order, titles the chat, and gives Gemini the profile', async () => {
    await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ allergies: ['Penicillin'], conditions: [] }) });
    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
    const events = await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'I have a mild fever since yesterday' });
    assert.deepEqual(events.map((e) => e.event), ['meta', 'delta', 'delta', 'done']);
    assert.equal(events[0]!.data.title, 'I have a mild fever since yesterday');
    assert.match(calls[0]!.system, /Allergies: Penicillin/);

    const loaded = await get<{ title: string; messages: Array<{ id: string; role: string; text: string }> }>(`/api/conversations/${conv.id}`, 'alice');
    assert.equal(loaded.title, 'I have a mild fever since yesterday');
    assert.deepEqual(loaded.messages.map((m) => m.role), ['user', 'assistant']);
    assert.equal(loaded.messages[1]!.text, 'Take rest and fluids.');
    assert.equal(loaded.messages[1]!.id, events.find((e) => e.event === 'done')!.data.messageId);

    await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'What about paracetamol?' });
    assert.deepEqual(calls[1]!.history.map((h) => h.role), ['user', 'assistant', 'user']);
    const list = await get<{ conversations: Array<{ id: string; preview: string }> }>('/api/conversations', 'alice');
    assert.equal(list.conversations.length, 1);
  });

  it('flags emergencies and stores the red flag', async () => {
    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
    const events = await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'I have crushing chest pain' });
    assert.equal(events.find((e) => e.event === 'safety')?.data.level, 'emergency');
    const loaded = await get<{ messages: Array<{ redFlag: { level: string } | null }> }>(`/api/conversations/${conv.id}`, 'alice');
    assert.equal(loaded.messages[1]!.redFlag?.level, 'emergency');
  });

  it('keeps the user message and reports an error when Gemini fails', async () => {
    geminiFails = true;
    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
    const events = await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'Headache for two days' });
    assert.deepEqual(events.map((e) => e.event), ['meta', 'error']);
    assert.equal((await get<{ messages: unknown[] }>(`/api/conversations/${conv.id}`, 'alice')).messages.length, 1);
  });

  it("never lets one user touch another user's data", async () => {
    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
    assert.equal((await api(`/api/conversations/${conv.id}`, 'bob')).status, 404);
    assert.equal((await api(`/api/conversations/${conv.id}/messages`, 'bob', { method: 'POST', body: json({ text: 'hi' }) })).status, 404);
    assert.equal((await api(`/api/conversations/${conv.id}`, 'bob', { method: 'DELETE' })).status, 404);
    assert.equal((await api(`/api/conversations/${conv.id}`, 'bob', { method: 'PATCH', body: json({ title: 'x' }) })).status, 404);
    assert.equal((await get<{ conversations: unknown[] }>('/api/conversations', 'bob')).conversations.length, 0);
    assert.equal((await api('/api/conversations/not-a-uuid', 'alice')).status, 404); // malformed id → 404, not 500
    assert.equal((await api('/api/reports/not-a-uuid', 'alice')).status, 404);
  });

  it('renames and deletes a conversation; messages cascade', async () => {
    const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
    await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'hello there' });
    const ren = await api(`/api/conversations/${conv.id}`, 'alice', { method: 'PATCH', body: json({ title: 'Fever notes' }) });
    assert.equal(((await ren.json()) as { title: string }).title, 'Fever notes');
    assert.equal((await api(`/api/conversations/${conv.id}`, 'alice', { method: 'DELETE' })).status, 204);
    assert.equal((await api(`/api/conversations/${conv.id}`, 'alice')).status, 404);
    assert.equal(psql(`select count(*) from public.messages where conversation_id='${conv.id}'`), '0');
  });

  describe('reports', () => {
    it('analyses an upload, stores it, fills last diagnosis, and adds it to chat history', async () => {
      const res = await api('/api/reports', 'alice', { method: 'POST', body: form(await png(), { note: 'blood test from last week' }) });
      assert.equal(res.status, 201);
      const out = (await res.json()) as { report: { id: string }; conversationId: string; messages: Array<{ role: string; text: string; reportId: string }>; lastDiagnosisUpdated: boolean };
      assert.equal(out.lastDiagnosisUpdated, true);
      assert.deepEqual(out.messages.map((m) => m.role), ['user', 'assistant']);
      assert.equal(out.messages[0]!.reportId, out.report.id);
      assert.match(out.messages[1]!.text, /AI-suggested/);
      assert.equal(files.size, 1);

      const me = await get<{ lastDiagnosis: { label: string; source: string; basis: string; reportId: string } }>('/api/me', 'alice');
      assert.deepEqual([me.lastDiagnosis.label, me.lastDiagnosis.source, me.lastDiagnosis.basis, me.lastDiagnosis.reportId], ['Possible iron-deficiency anemia', 'gemini', 'ai_suggestion', out.report.id]);

      const conv = await get<{ messages: Array<{ reportId: string | null }> }>(`/api/conversations/${out.conversationId}`, 'alice');
      assert.equal(conv.messages.length, 2);
      await sse(`/api/conversations/${out.conversationId}/messages`, 'alice', { text: 'Should I worry?' });
      assert.match(calls[0]!.history.map((h) => h.text).join('\n'), /Hemoglobin/);

      const list = await get<{ reports: Array<{ id: string; title: string }> }>('/api/reports', 'alice');
      assert.equal(list.reports[0]!.title, 'Complete blood count');
      const detail = await get<{ analysis: { findings: unknown[] } }>(`/api/reports/${out.report.id}`, 'alice');
      assert.equal(detail.analysis.findings.length, 1);
      const img = await api(`/api/reports/${out.report.id}/image`, 'alice');
      assert.equal(img.headers.get('content-type'), 'image/jpeg');
      assert.equal((await sharp(Buffer.from(await img.arrayBuffer())).metadata()).format, 'jpeg');

      assert.equal((await api(`/api/reports/${out.report.id}`, 'bob')).status, 404);
      assert.equal((await api(`/api/reports/${out.report.id}/image`, 'bob')).status, 404);

      assert.equal((await api(`/api/reports/${out.report.id}`, 'alice', { method: 'DELETE' })).status, 204);
      assert.equal(files.size, 0, 'image file should be removed with the report');
      assert.equal((await get<{ lastDiagnosis: unknown }>('/api/me', 'alice')).lastDiagnosis, null);
    });

    it('reuses an open conversation when conversationId is supplied', async () => {
      const conv = (await (await api('/api/conversations', 'alice', { method: 'POST' })).json()) as { id: string };
      await sse(`/api/conversations/${conv.id}/messages`, 'alice', { text: 'my reports' });
      const out = (await (await api('/api/reports', 'alice', { method: 'POST', body: form(await png(), { conversationId: conv.id }) })).json()) as { conversationId: string };
      assert.equal(out.conversationId, conv.id);
      assert.equal((await get<{ messages: unknown[] }>(`/api/conversations/${conv.id}`, 'alice')).messages.length, 4);
    });

    it('lets the user edit and clear the last diagnosis', async () => {
      assert.equal((await api('/api/me/diagnosis', 'alice', { method: 'PUT', body: json({ label: 'Type 2 diabetes', notes: 'Dr. Rao, 2024' }) })).status, 200);
      const me = await get<{ lastDiagnosis: { label: string; source: string; notes: string } }>('/api/me', 'alice');
      assert.deepEqual([me.lastDiagnosis.label, me.lastDiagnosis.source, me.lastDiagnosis.notes], ['Type 2 diabetes', 'user', 'Dr. Rao, 2024']);
      assert.equal((await api('/api/me/diagnosis', 'alice', { method: 'DELETE' })).status, 204);
      assert.equal((await get<{ lastDiagnosis: unknown }>('/api/me', 'alice')).lastDiagnosis, null);
    });

    it('rejects non-images, missing files, and unreadable documents', async () => {
      const f = new FormData();
      f.append('image', new Blob([Buffer.from('definitely not an image')], { type: 'image/png' }), 'x.png');
      assert.equal((await api('/api/reports', 'alice', { method: 'POST', body: f })).status, 415);
      assert.equal((await api('/api/reports', 'alice', { method: 'POST', body: new FormData() })).status, 400);
      nextAnalysis = { documentType: 'not_medical', readable: false, title: 'x', summary: 'This looks like a photo of a dog, not a medical document.' };
      const bad = await api('/api/reports', 'alice', { method: 'POST', body: form(await png()) });
      assert.equal(bad.status, 422);
      assert.equal((await get<{ reports: unknown[] }>('/api/reports', 'alice')).reports.length, 0);
      assert.equal(files.size, 0);
    });

    it('does not overwrite last diagnosis when the document names none', async () => {
      await api('/api/me/diagnosis', 'alice', { method: 'PUT', body: json({ label: 'Hypertension' }) });
      nextAnalysis = { ...cbc, diagnosis: null };
      const r = await api('/api/reports', 'alice', { method: 'POST', body: form(await png()) });
      assert.equal(r.status, 201);
      assert.equal((await get<{ lastDiagnosis: { label: string } }>('/api/me', 'alice')).lastDiagnosis.label, 'Hypertension');
    });
  });

  it('deleting the account erases all of the user’s rows and files but not other users’', async () => {
    await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ allergies: [], conditions: [] }) });
    await api('/api/reports', 'alice', { method: 'POST', body: form(await png()) });
    await api('/api/me', 'bob');
    assert.equal(files.size, 1);
    assert.equal((await api('/api/me', 'alice', { method: 'DELETE' })).status, 204);
    for (const t of ['profiles', 'conversations', 'messages', 'reports']) {
      const col = t === 'profiles' ? 'id' : 'user_id';
      assert.equal(psql(`select count(*) from public.${t} where ${col}='${ALICE}'`), '0', `${t} should be empty for alice`);
    }
    assert.equal(files.size, 0);
    assert.equal(psql(`select count(*) from public.profiles where id='${BOB}'`), '1');
  });

  it('browser-side keys cannot read health data directly (RLS + revoked grants)', async () => {
    await api('/api/me/profile', 'alice', { method: 'PUT', body: json({ allergies: ['Penicillin'], conditions: [] }) });
    for (const role of ['anon', 'authenticated']) {
      const key = jwt({ role, sub: ALICE });
      for (const table of ['profiles', 'conversations', 'messages', 'reports']) {
        const r = await fetch(`${PGRST}/${table}?select=*`, { headers: { Authorization: `Bearer ${key}` } });
        const body = await r.text();
        assert.ok(!r.ok, `${role} must not read ${table}, got ${r.status}: ${body.slice(0, 80)}`);
        const w = await fetch(`${PGRST}/${table}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}' });
        assert.ok(!w.ok, `${role} must not write ${table}`);
      }
    }
  });
});
