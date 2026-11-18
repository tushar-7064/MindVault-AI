/**
 * Usage tracking and limits. Defaults come from .env; admins can override
 * them per user (user_limits table). NULL override = use the default.
 */
const { query } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');

const MB = 1024 * 1024;

// Request types in usage_logs that count against the daily AI limit.
const AI_REQUEST_TYPES = ['chat', 'summarize', 'explain', 'quiz', 'interview-questions', 'edit', 'summary', 'flashcards', 'quiz_generate', 'compare'];

function defaults() {
  return {
    max_documents: Number(process.env.DEFAULT_MAX_DOCUMENTS) || 100,
    max_storage_bytes: (Number(process.env.DEFAULT_MAX_STORAGE_MB) || 1024) * MB,
    max_ai_requests_per_day: Number(process.env.DEFAULT_MAX_AI_REQUESTS_PER_DAY) || 200,
  };
}

async function getLimits(userId) {
  const d = defaults();
  const { rows } = await query(`SELECT * FROM user_limits WHERE user_id = $1`, [userId]);
  const o = rows[0] || {};
  return {
    max_documents: o.max_documents ?? d.max_documents,
    max_storage_bytes: Number(o.max_storage_bytes ?? d.max_storage_bytes),
    max_ai_requests_per_day: o.max_ai_requests_per_day ?? d.max_ai_requests_per_day,
    overridden: Boolean(rows[0]),
  };
}

async function getUsage(userId) {
  const { rows } = await query(
    `SELECT
       (SELECT COUNT(*) FROM documents WHERE user_id = $1)::int                                   AS documents,
       (SELECT COALESCE(SUM(file_size), 0) FROM documents WHERE user_id = $1)::bigint             AS storage_bytes,
       (SELECT COUNT(*) FROM usage_logs WHERE user_id = $1 AND request_type = ANY($2)
          AND created_at >= date_trunc('day', now()))::int                                         AS ai_requests_today,
       (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id
          WHERE c.user_id = $1 AND m.role = 'user')::int                                           AS questions_total,
       (SELECT COALESCE(SUM(tokens_used), 0) FROM usage_logs WHERE user_id = $1)::bigint          AS tokens_total,
       (SELECT COUNT(*) FROM documents WHERE user_id = $1 AND status = 'processing')::int         AS processing_now,
       (SELECT COUNT(*) FROM documents WHERE user_id = $1 AND status = 'failed')::int             AS failed_documents,
       (SELECT COUNT(*) FROM documents WHERE user_id = $1 AND ocr_used)::int                      AS ocr_documents`,
    [userId, AI_REQUEST_TYPES]
  );
  const r = rows[0];
  return { ...r, storage_bytes: Number(r.storage_bytes), tokens_total: Number(r.tokens_total) };
}

async function assertCanUpload(userId, newFileSize) {
  const [limits, usage] = await Promise.all([getLimits(userId), getUsage(userId)]);
  if (usage.documents >= limits.max_documents) {
    throw new ApiError(429, `Document limit reached (${limits.max_documents}). Delete a document or ask an admin to raise your limit.`);
  }
  if (usage.storage_bytes + (newFileSize || 0) > limits.max_storage_bytes) {
    throw new ApiError(429, `Storage limit reached (${Math.round(limits.max_storage_bytes / MB)} MB). Delete documents to free space.`);
  }
}

async function assertCanUseAI(userId) {
  const [limits, usage] = await Promise.all([getLimits(userId), getUsage(userId)]);
  if (usage.ai_requests_today >= limits.max_ai_requests_per_day) {
    throw new ApiError(429, `Daily AI limit reached (${limits.max_ai_requests_per_day} requests). It resets at midnight.`);
  }
}

async function setLimits(userId, { max_documents, max_storage_mb, max_ai_requests_per_day }) {
  const toInt = (v) => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.floor(Number(v))));
  const mb = toInt(max_storage_mb);
  await query(
    `INSERT INTO user_limits (user_id, max_documents, max_storage_bytes, max_ai_requests_per_day, updated_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (user_id) DO UPDATE SET max_documents = EXCLUDED.max_documents,
       max_storage_bytes = EXCLUDED.max_storage_bytes,
       max_ai_requests_per_day = EXCLUDED.max_ai_requests_per_day, updated_at = now()`,
    [userId, toInt(max_documents), mb === null ? null : mb * MB, toInt(max_ai_requests_per_day)]
  );
}

module.exports = { getLimits, getUsage, assertCanUpload, assertCanUseAI, setLimits, AI_REQUEST_TYPES };
