const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { query } = require('../config/db');
const { getLimits, getUsage, setLimits } = require('../services/limitService');

async function ollamaStatus() {
  const base = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!r.ok) return { reachable: false };
    const data = await r.json();
    return { reachable: true, models: (data.models || []).map((m) => m.name) };
  } catch {
    return { reachable: false };
  }
}

// GET /api/admin/stats
const stats = asyncHandler(async (req, res) => {
  const { rows } = await query(`
    SELECT
      (SELECT COUNT(*) FROM users)::int AS total_users,
      (SELECT COUNT(DISTINCT user_id) FROM usage_logs WHERE created_at >= now() - interval '7 days')::int AS active_users_7d,
      (SELECT COUNT(*) FROM documents)::int AS total_documents,
      (SELECT COALESCE(SUM(file_size), 0) FROM documents)::bigint AS total_storage_bytes,
      (SELECT COUNT(*) FROM messages WHERE role = 'user')::int AS ai_questions,
      (SELECT COUNT(*) FROM usage_logs WHERE created_at >= date_trunc('day', now()))::int AS ai_requests_today,
      (SELECT COALESCE(SUM(tokens_used), 0) FROM usage_logs)::bigint AS tokens_total,
      (SELECT COUNT(*) FROM documents WHERE status = 'ready')::int AS docs_ready,
      (SELECT COUNT(*) FROM documents WHERE status = 'processing')::int AS docs_processing,
      (SELECT COUNT(*) FROM documents WHERE status = 'failed')::int AS docs_failed,
      (SELECT COUNT(*) FROM documents WHERE ocr_used)::int AS docs_ocr,
      (SELECT COUNT(*) FROM document_chunks)::int AS total_chunks,
      (SELECT COUNT(*) FROM conversations)::int AS conversations,
      (SELECT COUNT(*) FROM document_versions WHERE version_number > 1)::int AS edits_versions
  `);
  const { rows: byType } = await query(
    `SELECT request_type, COUNT(*)::int AS requests, COALESCE(SUM(tokens_used), 0)::int AS tokens
       FROM usage_logs GROUP BY request_type ORDER BY requests DESC`
  );
  const { rows: failed } = await query(
    `SELECT d.id, d.file_name, d.error_message, d.created_at, u.email
       FROM documents d JOIN users u ON u.id = d.user_id
      WHERE d.status = 'failed' ORDER BY d.created_at DESC LIMIT 20`
  );
  const r = rows[0];
  res.json({
    success: true,
    data: {
      totals: { ...r, total_storage_bytes: Number(r.total_storage_bytes), tokens_total: Number(r.tokens_total) },
      usageByType: byType,
      failedJobs: failed,
      system: {
        uptimeSeconds: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1048576),
        node: process.version,
        llmModel: process.env.LLM_MODEL || 'qwen3:1.7b',
        embeddingModel: process.env.EMBEDDING_MODEL || 'embeddinggemma',
        embeddingDimensions: Number(process.env.EMBEDDING_DIMENSIONS) || 768,
        ollama: await ollamaStatus(),
      },
    },
    message: 'Success',
  });
});

// GET /api/admin/users?search=&page=
const listUsers = asyncHandler(async (req, res) => {
  const limit = 25;
  const offset = (Math.max(Number(req.query.page) || 1, 1) - 1) * limit;
  const search = String(req.query.search || '').trim().slice(0, 100);
  const { rows } = await query(
    `SELECT u.id, u.email, u.name, u.role, u.created_at,
            (SELECT COUNT(*) FROM documents d WHERE d.user_id = u.id)::int AS documents,
            (SELECT COALESCE(SUM(file_size), 0) FROM documents d WHERE d.user_id = u.id)::bigint AS storage_bytes,
            (SELECT COUNT(*) FROM usage_logs l WHERE l.user_id = u.id)::int AS ai_requests,
            (SELECT MAX(created_at) FROM usage_logs l WHERE l.user_id = u.id) AS last_active
       FROM users u
      WHERE ($1 = '' OR u.email ILIKE '%' || $1 || '%' OR u.name ILIKE '%' || $1 || '%')
      ORDER BY u.created_at DESC LIMIT $2 OFFSET $3`,
    [search, limit, offset]
  );
  const { rows: c } = await query(
    `SELECT COUNT(*)::int AS n FROM users u WHERE ($1 = '' OR u.email ILIKE '%' || $1 || '%' OR u.name ILIKE '%' || $1 || '%')`,
    [search]
  );
  res.json({ success: true, data: { users: rows.map((u) => ({ ...u, storage_bytes: Number(u.storage_bytes) })), total: c[0].n }, message: 'Success' });
});

// GET /api/admin/users/:id  (usage + limits for one user)
const getUser = asyncHandler(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(400, 'Invalid user id');
  const [usage, limits] = await Promise.all([getUsage(req.params.id), getLimits(req.params.id)]);
  res.json({ success: true, data: { usage, limits }, message: 'Success' });
});

// PUT /api/admin/users/:id/limits  { max_documents, max_storage_mb, max_ai_requests_per_day }  (null = default)
const updateLimits = asyncHandler(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw new ApiError(400, 'Invalid user id');
  const { rows } = await query(`SELECT id FROM users WHERE id = $1`, [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'User not found');
  await setLimits(req.params.id, req.body || {});
  res.json({ success: true, data: { limits: await getLimits(req.params.id) }, message: 'Limits updated' });
});

module.exports = { stats, listUsers, getUser, updateLimits };
