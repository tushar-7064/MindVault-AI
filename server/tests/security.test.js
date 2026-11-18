const test = require('node:test');
const assert = require('node:assert');
const { stub } = require('./helpers');

process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

const tokens = { 'user-token': { uid: 'u-1', email: 'user@example.com' }, 'admin-token': { uid: 'a-1', email: 'admin@example.com' } };
stub('config/firebase.js', { auth: () => ({ verifyIdToken: async (t) => { if (!tokens[t]) throw Object.assign(new Error('bad'), { code: 'auth/invalid' }); return tokens[t]; } }) });

const queries = [];
stub('config/db.js', {
  pool: { connect: async () => ({ query: async () => ({ rows: [] }), release() {} }) },
  query: async (sql, params = []) => {
    queries.push({ sql, params });
    if (/INSERT INTO users/.test(sql)) {
      const admin = params[0] === 'a-1';
      return { rows: [{ id: admin ? 'aaaaaaaa-0000-0000-0000-000000000001' : 'bbbbbbbb-0000-0000-0000-000000000002', firebase_uid: params[0], email: params[1], name: null, role: admin ? 'admin' : 'user' }] };
    }
    return { rows: [] };
  },
});

const app = require('../app');
let server; let base;
test.before(async () => { await new Promise((r) => (server = app.listen(0, r))); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

const call = (path, { method = 'GET', token, body } = {}) =>
  fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });

const UUID = '11111111-1111-1111-1111-111111111111';

test('protected endpoints reject missing / invalid tokens', async () => {
  for (const p of ['/api/documents', '/api/conversations', '/api/study/quizzes', '/api/notifications', '/api/shared', '/api/admin/stats', '/api/auth/me']) {
    assert.strictEqual((await call(p)).status, 401, p);
    assert.strictEqual((await call(p, { token: 'nope' })).status, 401, p);
  }
});

test('admin endpoints are admin-only', async () => {
  assert.strictEqual((await call('/api/admin/stats', { token: 'user-token' })).status, 403);
  assert.strictEqual((await call('/api/admin/users', { token: 'user-token' })).status, 403);
  assert.strictEqual((await call(`/api/admin/users/${UUID}/limits`, { method: 'PUT', token: 'user-token', body: { max_documents: 1000000 } })).status, 403);
});

test('another user\'s documents / shares / quizzes are not reachable', async () => {
  // The stubbed database finds nothing for this user -> 404, never someone else's data.
  assert.strictEqual((await call(`/api/documents/${UUID}`, { token: 'user-token' })).status, 404);
  assert.strictEqual((await call(`/api/shared/${UUID}`, { token: 'user-token' })).status, 404);
  assert.strictEqual((await call(`/api/documents/${UUID}/shares`, { token: 'user-token' })).status, 404);
  assert.strictEqual((await call(`/api/documents/${UUID}/shares`, { method: 'POST', token: 'user-token', body: { email: 'x@y.com' } })).status, 404);
  assert.strictEqual((await call(`/api/study/quizzes/${UUID}`, { token: 'user-token' })).status, 404);
  assert.strictEqual((await call(`/api/documents/${UUID}/versions`, { token: 'user-token' })).status, 404);
});

test('input validation returns 400, not 500', async () => {
  assert.strictEqual((await call('/api/documents/not-a-uuid', { token: 'user-token' })).status, 400);
  assert.strictEqual((await call(`/api/documents/${UUID}/category`, { method: 'PUT', token: 'user-token', body: { category: 'Hacking' } })).status, 400);
  assert.strictEqual((await call('/api/study/quizzes', { method: 'POST', token: 'user-token', body: { documentId: 'x' } })).status, 400);
  assert.strictEqual((await call('/api/search', { method: 'POST', token: 'user-token', body: {} })).status, 400);
});

test('every database query for user data is scoped by user id', async () => {
  queries.length = 0;
  await call(`/api/documents/${UUID}`, { token: 'user-token' });
  const docQuery = queries.find((q) => /FROM documents/.test(q.sql));
  assert.ok(docQuery && /user_id/.test(docQuery.sql));
  assert.ok(docQuery.params.includes('bbbbbbbb-0000-0000-0000-000000000002'));
});

test('security headers and CORS', async () => {
  const r = await call('/api/documents', { token: 'user-token' });
  assert.ok(r.headers.get('x-content-type-options'));
  const evil = await fetch(base + '/api/documents', { headers: { Origin: 'https://evil.example', Authorization: 'Bearer user-token' } });
  assert.notStrictEqual(evil.headers.get('access-control-allow-origin'), 'https://evil.example');
});
