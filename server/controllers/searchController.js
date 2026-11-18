const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { query } = require('../config/db');
const documentModel = require('../models/documentModel');
const { searchUserDocuments } = require('../services/vectorSearchService');
const { parseDocumentFilters } = require('./documentController');

const SORTS = ['relevance', 'newest', 'oldest', 'name'];

/**
 * POST /api/search
 * Body: { query?, type?, category?, tags?: string[], tagMode?: 'all'|'any',
 *         dateFrom?, dateTo?, sort?: relevance|newest|oldest|name, limit? }
 *
 * Filters combine with AND. With a text query the result is ranked by
 * relevance (semantic match on content, plus name/tag matches). Without a
 * query, matching documents are listed.
 */
const search = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const text = typeof body.query === 'string' ? body.query.trim().slice(0, 500) : '';
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 50);
  const sort = SORTS.includes(body.sort) ? body.sort : text ? 'relevance' : 'newest';

  const filters = parseDocumentFilters({
    type: body.type,
    category: body.category,
    tags: Array.isArray(body.tags) ? body.tags.join(',') : body.tags,
    tagMode: body.tagMode,
    from: body.dateFrom,
    to: body.dateTo,
  });
  const filtersActive = Object.keys(filters).length > 0;

  if (!text && !filtersActive) throw new ApiError(400, 'Enter a search term or choose at least one filter');

  // 1. Documents that satisfy the filters (always scoped to this user, ready documents only).
  const { where, params } = documentModel.buildDocumentFilters(req.user.id, filters);
  const { rows: docs } = await query(
    `SELECT d.id, d.file_name, d.file_type, d.category, d.created_at,
            ${documentModel.TAGS_SUBQUERY} AS tags
       FROM documents d
      WHERE ${where} AND d.status = 'ready'`,
    params
  );
  if (docs.length === 0) return res.json({ success: true, data: { results: [] }, message: 'Success' });
  const byId = new Map(docs.map((d) => [d.id, d]));

  const decorate = (d) => ({
    fileName: d.file_name,
    fileType: d.file_type,
    category: d.category,
    tags: d.tags,
    createdAt: d.created_at,
  });

  let results = [];

  if (text) {
    // 2a. semantic matches inside the filtered documents
    const chunks = await searchUserDocuments({
      userId: req.user.id,
      questionText: text,
      documentIds: docs.map((d) => d.id),
      topK: limit,
    });
    results = chunks.map((c) => ({
      documentId: c.document_id,
      ...decorate(byId.get(c.document_id)),
      chunkText: c.chunk_text,
      chunkIndex: c.chunk_index,
      page: c.page_number || null,
      section: c.section || null,
      similarity: c.similarity,
      matchType: 'content',
    }));

    // 2b. name / tag matches that content search did not already return
    const needle = text.toLowerCase();
    const seen = new Set(results.map((r) => r.documentId));
    for (const d of docs) {
      if (seen.has(d.id)) continue;
      const nameHit = d.file_name.toLowerCase().includes(needle);
      const tagHit = d.tags.some((t) => t.includes(needle));
      if (nameHit || tagHit) {
        results.push({
          documentId: d.id,
          ...decorate(d),
          chunkText: '',
          chunkIndex: null,
          page: null,
          section: null,
          similarity: nameHit ? 0.95 : 0.9,
          matchType: nameHit ? 'name' : 'tag',
        });
      }
    }
  } else {
    results = docs.map((d) => ({
      documentId: d.id,
      ...decorate(d),
      chunkText: '',
      chunkIndex: null,
      page: null,
      section: null,
      similarity: null,
      matchType: 'filter',
    }));
  }

  const sorters = {
    relevance: (a, b) => (b.similarity ?? 0) - (a.similarity ?? 0),
    newest: (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    name: (a, b) => a.fileName.localeCompare(b.fileName),
  };
  results.sort(sorters[sort]);

  res.json({ success: true, data: { results: results.slice(0, limit) }, message: 'Success' });
});

module.exports = { search };
