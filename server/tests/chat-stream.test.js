const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { stub } = require('./helpers');

process.env.OLLAMA_BASE_URL = 'http://127.0.0.1:18434';
process.env.LLM_TIMEOUT_MS = '8000';

const DOC_ID = '11111111-1111-1111-1111-111111111111';
const msgs = [];
let chunks = [];
let lastStreamBody = null;

const ollama = http.createServer((req, res) => {
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => {
    const body = JSON.parse(b || '{}');
    if (!body.stream) return res.end(JSON.stringify({ message: { content: 'standalone question' }, done: true }));
    lastStreamBody = body;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    const words = ['The ', 'answer ', 'is ', '42 ', '[1].'];
    let i = 0;
    const t = setInterval(() => {
      if (i < words.length) res.write(JSON.stringify({ message: { content: words[i++] }, done: false }) + '\n');
      else { res.write(JSON.stringify({ message: { content: '' }, done: true, eval_count: 5, prompt_eval_count: 10 }) + '\n'); res.end(); clearInterval(t); }
    }, 60);
    res.on('close', () => clearInterval(t));
  });
});

stub('models/conversationModel.js', {
  getConversation: async () => ({ id: '22222222-2222-2222-2222-222222222222', document_ids: [DOC_ID] }),
  createConversation: async (u, t, d) => ({ id: '22222222-2222-2222-2222-222222222222', document_ids: d }),
  setConversationDocuments: async () => {},
  getRecentMessages: async () => [{ role: 'user', content: 'What is this about?' }, { role: 'assistant', content: 'A report.' }],
  addMessage: async (m) => { msgs.push(m); return { id: 'm' + msgs.length, ...m }; },
  touchConversation: async () => {},
});
stub('models/usageModel.js', { logUsage: async () => {} });
stub('models/notificationModel.js', { notify: async () => {} });
stub('services/limitService.js', { assertCanUseAI: async () => {}, assertCanUpload: async () => {} });
stub('services/vectorSearchService.js', { searchUserDocuments: async () => chunks, countReadyDocuments: async () => 1, filterOwnedDocumentIds: async (u, ids) => ids });
let proposalChanges = [];
stub('controllers/documentController.js', {
  createEditProposal: async ({ instruction, onProgress }) => {
    onProgress({ current: 1, total: 1 });
    return { id: '33333333-3333-3333-3333-333333333333', instruction, base_version: 1, status: 'pending', note: '', changes: proposalChanges };
  },
});
stub('models/documentModel.js', { getDocumentById: async (id) => ({ id, file_name: 'Report.pdf', status: 'ready' }) });
stub('config/db.js', { query: async () => ({ rows: [{ id: DOC_ID }] }), pool: {} });

const express = require('express');
const { chatStream } = require('../controllers/chatController');
const { errorHandler } = require('../middleware/errorHandler');

let server;
test.before(async () => {
  await new Promise((r) => ollama.listen(18434, r));
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { id: 'u1' }; next(); });
  app.post('/chat/stream', chatStream);
  app.use(errorHandler);
  await new Promise((r) => (server = app.listen(18435, r)));
});
test.after(() => { server.close(); ollama.close(); });

const post = (body, signal) => fetch('http://127.0.0.1:18435/chat/stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
const events = (txt) => txt.split('\n\n').filter(Boolean).map((e) => ({ event: e.split('\n')[0].slice(7), data: JSON.parse(e.split('\n')[1].slice(6)) }));

test('streams tokens with sources, history and a saved answer', async () => {
  msgs.length = 0;
  chunks = [{ document_id: DOC_ID, file_name: 'Report.pdf', chunk_index: 0, page_number: 12, section: 'Conclusion', chunk_text: 'The answer is 42.', similarity: 0.8 }];
  const r = await post({ question: 'What are the three main points?', conversationId: '22222222-2222-2222-2222-222222222222', documentIds: [DOC_ID] });
  assert.strictEqual(r.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const ev = events(await r.text());
  assert.strictEqual(ev[0].event, 'meta');
  assert.strictEqual(ev[0].data.sources[0].page, 12);
  assert.strictEqual(ev.filter((e) => e.event === 'token').map((e) => e.data.text).join(''), 'The answer is 42 [1].');
  assert.strictEqual(ev.at(-1).event, 'done');
  assert.deepStrictEqual(lastStreamBody.messages.map((m) => m.role), ['system', 'user', 'assistant', 'user'], 'previous turns are sent');
  assert.strictEqual(msgs.at(-1).role, 'assistant');
});

test('cancelling keeps the partial answer', async () => {
  msgs.length = 0;
  const ac = new AbortController();
  const r = await post({ question: 'What are the three main points?', documentIds: [DOC_ID] }, ac.signal);
  const reader = r.body.getReader();
  await reader.read(); await reader.read();
  ac.abort();
  await new Promise((r2) => setTimeout(r2, 400));
  const saved = msgs.filter((m) => m.role === 'assistant').pop();
  assert.ok(saved && saved.content.length > 0 && saved.content.length < 'The answer is 42 [1].'.length);
});

test('nothing retrieved -> "not found", model not called', async () => {
  lastStreamBody = null; chunks = [];
  const ev = events(await (await post({ question: 'What is the budget?', documentIds: [DOC_ID] })).text());
  assert.match(ev.find((e) => e.event === 'token').data.text, /couldn't find/);
  assert.strictEqual(lastStreamBody, null);
  assert.deepStrictEqual(ev[0].data.sources, []);
});

test('edit request produces a preview, not a change', async () => {
  proposalChanges = [{ index: 2, type: 'replace', original: 'a u b', proposed: 'a you b', diff: [] }];
  const ev = events(await (await post({ question: 'Fix the grammar.', documentIds: [DOC_ID] })).text());
  const names = ev.map((e) => e.event);
  assert.ok(names.includes('status') && names.includes('edit_preview') && names.at(-1) === 'done');
  assert.strictEqual(ev.find((e) => e.event === 'edit_preview').data.proposal.status, 'pending');
  assert.strictEqual(msgs.at(-1).metadata.type, 'edit_proposal');
});

test('input validation', async () => {
  let r = await post({ question: 'x', documentIds: ['bad'] });
  assert.strictEqual(r.status, 400);
  r = await post({ question: '   ' });
  assert.strictEqual(r.status, 400);
});
