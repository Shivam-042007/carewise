import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';

// Boots the real Express app. No network calls are made: every request below is rejected
// before Supabase or Gemini would be contacted.
process.env.NODE_ENV = 'test';
process.env.GEMINI_API_KEY = 'test-key';
process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // nothing listens here; no request below ever needs it
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key_for_unit_tests_only';
process.env.CORS_ORIGINS = 'http://localhost:3000';

const { app } = await import('./index.js').catch((e) => {
  throw e;
});

let server: Server;
let base = '';

describe('HTTP surface', () => {
  before(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  });
  after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('GET /health is public', async () => {
    const r = await fetch(`${base}/health`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  });

  for (const path of ['/api/me', '/api/conversations', '/api/reports']) {
    it(`GET ${path} requires a token`, async () => {
      const r = await fetch(base + path);
      assert.equal(r.status, 401);
      assert.equal(((await r.json()) as { error: string }).error, 'unauthenticated');
    });
  }

  it('rejects a malformed bearer token', async () => {
    const r = await fetch(`${base}/api/me`, { headers: { Authorization: 'Bearer not-a-real-token' } });
    assert.equal(r.status, 401);
  });

  it('sets security headers and no x-powered-by', async () => {
    const r = await fetch(`${base}/health`);
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.ok(r.headers.get('x-content-type-options'));
  });

  it('only allows configured CORS origins', async () => {
    const ok = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:3000' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    const bad = await fetch(`${base}/health`, { headers: { Origin: 'https://evil.example' } });
    assert.notEqual(bad.headers.get('access-control-allow-origin'), 'https://evil.example');
  });

  it('answers CORS preflight for PATCH with Authorization', async () => {
    const r = await fetch(`${base}/api/conversations/abc`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3000',
        'Access-Control-Request-Method': 'PATCH',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    });
    assert.equal(r.status, 204);
    assert.match(r.headers.get('access-control-allow-methods') ?? '', /PATCH/);
  });
});
