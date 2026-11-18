const { query } = require("../config/db");

/* =========================================================
   CREATE DOCUMENT
========================================================= */

async function createDocument({
  userId,
  fileName,
  fileUrl,
  storageKey,
  fileType,
  fileSize,
}) {
  const { rows } = await query(
    `
    INSERT INTO documents (
      user_id,
      file_name,
      file_url,
      storage_key,
      file_type,
      file_size,
      status
    )
    VALUES ($1, $2, $3, $4, $5, $6, 'uploading')
    RETURNING *
    `,
    [
      userId,
      fileName,
      fileUrl,
      storageKey,
      fileType,
      fileSize,
    ]
  );

  return rows[0];
}

/* =========================================================
   LIST DOCUMENTS
========================================================= */

const CATEGORIES = ["Education", "Work", "Finance", "Research", "Personal", "Other"];

const TAGS_SUBQUERY = `COALESCE(
  (SELECT array_agg(t.tag ORDER BY t.tag) FROM document_tags t WHERE t.document_id = d.id),
  '{}'
)`;

/**
 * Builds the WHERE clause shared by listing and search.
 * Supported filters: q (name contains), type, category, tags[] (+ tagMode all|any),
 * dateFrom, dateTo. Always scoped to the user.
 */
function buildDocumentFilters(userId, filters = {}, startIndex = 1) {
  const params = [userId];
  const conditions = [`d.user_id = $${startIndex}`];
  const next = (value) => {
    params.push(value);
    return `$${startIndex + params.length - 1}`;
  };

  if (filters.q) conditions.push(`d.file_name ILIKE ${next(`%${String(filters.q).replace(/[%_\\]/g, "\\$&")}%`)}`);
  if (filters.type) conditions.push(`d.file_type = ${next(String(filters.type).toLowerCase())}`);
  if (filters.category) conditions.push(`d.category = ${next(filters.category)}`);
  if (filters.dateFrom) conditions.push(`d.created_at >= ${next(filters.dateFrom)}::timestamptz`);
  if (filters.dateTo) conditions.push(`d.created_at < (${next(filters.dateTo)}::date + 1)`);

  if (Array.isArray(filters.tags) && filters.tags.length > 0) {
    const tagParam = next(filters.tags);
    if (filters.tagMode === "any") {
      conditions.push(
        `EXISTS (SELECT 1 FROM document_tags t WHERE t.document_id = d.id AND t.tag = ANY(${tagParam}::text[]))`
      );
    } else {
      const countParam = next(filters.tags.length);
      conditions.push(
        `(SELECT COUNT(DISTINCT t.tag) FROM document_tags t WHERE t.document_id = d.id AND t.tag = ANY(${tagParam}::text[])) = ${countParam}`
      );
    }
  }

  return { where: conditions.join(" AND "), params };
}

const SORTS = {
  newest: "d.created_at DESC",
  oldest: "d.created_at ASC",
  name: "lower(d.file_name) ASC",
  size: "d.file_size DESC",
};

async function listDocumentsByUser(
  userId,
  { limit = 20, offset = 0, filters = {}, sort = "newest" } = {}
) {
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);
  const { where, params } = buildDocumentFilters(userId, filters);

  const { rows } = await query(
    `
    SELECT
      d.id,
      d.file_name,
      d.file_type,
      d.file_size,
      d.status,
      d.chunk_count,
      d.created_at,
      d.category,
      d.current_version,
      d.ocr_used,
      d.processing_stage,
      ${TAGS_SUBQUERY} AS tags
    FROM documents d
    WHERE ${where}
    ORDER BY ${SORTS[sort] || SORTS.newest}
    LIMIT $${params.length + 1}
    OFFSET $${params.length + 2}
    `,
    [...params, safeLimit, safeOffset]
  );

  const { rows: countRows } = await query(
    `SELECT COUNT(*)::int AS total FROM documents d WHERE ${where}`,
    params
  );

  return {
    documents: rows,
    total: countRows[0]?.total || 0,
    limit: safeLimit,
    offset: safeOffset,
  };
}

/* =========================================================
   GET DOCUMENT
========================================================= */

async function getDocumentById(id, userId) {
  const { rows } = await query(
    `
    SELECT *
    FROM documents
    WHERE id = $1
      AND user_id = $2
    `,
    [id, userId]
  );

  return rows[0] || null;
}

/* =========================================================
   DELETE DOCUMENT
========================================================= */

async function deleteDocument(id, userId) {
  const { rows } = await query(
    `
    DELETE FROM documents
    WHERE id = $1
      AND user_id = $2
    RETURNING storage_key
    `,
    [id, userId]
  );

  return rows[0] || null;
}

/* =========================================================
   USER STATS
========================================================= */

async function getUserStats(userId) {
  const { rows } = await query(
    `
    SELECT
      (
        SELECT COUNT(*)
        FROM documents
        WHERE user_id = $1
      )::int AS total_documents,

      (
        SELECT COALESCE(SUM(file_size), 0)
        FROM documents
        WHERE user_id = $1
      )::bigint AS storage_used,

      (
        SELECT COUNT(*)
        FROM messages m
        JOIN conversations c
          ON c.id = m.conversation_id
        WHERE c.user_id = $1
          AND m.role = 'user'
      )::int AS total_questions,

      (
        SELECT COUNT(*)
        FROM conversations
        WHERE user_id = $1
      )::int AS total_conversations
    `,
    [userId]
  );

  return (
    rows[0] || {
      total_documents: 0,
      storage_used: 0,
      total_questions: 0,
      total_conversations: 0,
    }
  );
}

/* =========================================================
   CATEGORY + TAGS
========================================================= */

async function setCategory(id, userId, category) {
  const { rows } = await query(
    `UPDATE documents SET category = $3 WHERE id = $1 AND user_id = $2 RETURNING id, category`,
    [id, userId, category]
  );
  return rows[0] || null;
}

async function getTags(documentId) {
  const { rows } = await query(
    `SELECT tag FROM document_tags WHERE document_id = $1 ORDER BY tag`,
    [documentId]
  );
  return rows.map((r) => r.tag);
}

const MAX_TAGS_PER_DOCUMENT = 15;

// Returns the updated tag list, or null when the document is not the user's.
async function addTag(id, userId, tag) {
  const doc = await getDocumentById(id, userId);
  if (!doc) return null;

  const existing = await getTags(id);
  if (!existing.includes(tag)) {
    if (existing.length >= MAX_TAGS_PER_DOCUMENT) {
      const err = new Error(`A document can have at most ${MAX_TAGS_PER_DOCUMENT} tags`);
      err.statusCode = 400;
      throw err;
    }
    await query(
      `INSERT INTO document_tags (document_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [id, tag]
    );
  }
  return getTags(id);
}

async function removeTag(id, userId, tag) {
  const doc = await getDocumentById(id, userId);
  if (!doc) return null;
  await query(`DELETE FROM document_tags WHERE document_id = $1 AND tag = $2`, [id, tag]);
  return getTags(id);
}

async function listUserTags(userId) {
  const { rows } = await query(
    `SELECT t.tag, COUNT(*)::int AS count
       FROM document_tags t
       JOIN documents d ON d.id = t.document_id
      WHERE d.user_id = $1
      GROUP BY t.tag
      ORDER BY t.tag`,
    [userId]
  );
  return rows;
}

async function getDocumentChunks(documentId) {
  const { rows } = await query(
    `SELECT id, chunk_index, page_number, section, chunk_text, token_count
     FROM document_chunks
     WHERE document_id = $1
     ORDER BY chunk_index ASC`,
    [documentId]
  );
  return rows;
}

module.exports = {
  CATEGORIES,
  buildDocumentFilters,
  TAGS_SUBQUERY,
  setCategory,
  getTags,
  addTag,
  removeTag,
  listUserTags,
  createDocument,
  listDocumentsByUser,
  getDocumentById,
  getDocumentChunks,
  deleteDocument,
  getUserStats,
};