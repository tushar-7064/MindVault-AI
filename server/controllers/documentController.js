const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { fileTypeFromMime } = require('../middleware/uploadMiddleware');
const storageService = require('../services/storageService');
const documentModel = require('../models/documentModel');
const { processDocument, reindexDocument } = require('../services/documentProcessingService');
const versionService = require('../services/documentVersionService');
const { generateEditProposal } = require('../services/documentEditService');
const { blockDiff } = require('../utils/diff');
const { logUsage } = require('../models/usageModel');
const { assertCanUpload, assertCanUseAI } = require('../services/limitService');
const { notify } = require('../models/notificationModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAG_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.+#-]{0,38}$/u;

function normalizeTag(raw) {
  const tag = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!TAG_RE.test(tag)) {
    throw new ApiError(400, 'Tags must be 1-40 characters (letters, numbers, spaces, - _ . + #).');
  }
  return tag;
}

function parseVersionNumber(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new ApiError(400, 'Invalid version number');
  return n;
}

async function requireDocument(req) {
  const document = await documentModel.getDocumentById(req.params.id, req.user.id);
  if (!document) throw new ApiError(404, 'Document not found');
  return document;
}

function parseDocumentFilters(query) {
  const filters = {};
  if (query.q) filters.q = String(query.q).slice(0, 200);
  if (query.type) filters.type = String(query.type).slice(0, 10);
  if (query.category) {
    if (!documentModel.CATEGORIES.includes(query.category)) throw new ApiError(400, 'Unknown category');
    filters.category = query.category;
  }
  const tagList = [query.tag, ...(query.tags ? String(query.tags).split(',') : [])]
    .filter(Boolean)
    .map((t) => String(t).trim().toLowerCase())
    .slice(0, 10);
  if (tagList.length) {
    filters.tags = [...new Set(tagList)];
    filters.tagMode = query.tagMode === 'any' ? 'any' : 'all';
  }
  const dateOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d));
  if (query.from) {
    if (!dateOk(query.from)) throw new ApiError(400, 'from must be YYYY-MM-DD');
    filters.dateFrom = query.from;
  }
  if (query.to) {
    if (!dateOk(query.to)) throw new ApiError(400, 'to must be YYYY-MM-DD');
    filters.dateTo = query.to;
  }
  return filters;
}

// POST /api/documents  (multipart/form-data, field name "file")
const uploadDocument = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'No file uploaded');

  const fileType = fileTypeFromMime(req.file.mimetype);
  await assertCanUpload(req.user.id, req.file.size);
  const { storageKey, fileUrl } = await storageService.uploadFile({
    userId: req.user.id,
    originalName: req.file.originalname,
    buffer: req.file.buffer,
    mimeType: req.file.mimetype,
  });

  const document = await documentModel.createDocument({
    userId: req.user.id,
    fileName: req.file.originalname,
    fileUrl,
    storageKey,
    fileType,
    fileSize: req.file.size,
  });

  // Kick off async processing (text extraction -> chunk -> embed -> pgvector).
  // Not awaited: the client polls GET /api/documents/:id for status updates.
  processDocument(document.id);

  notify(req.user.id, {
    type: 'document_uploaded',
    title: 'Document uploaded',
    message: `${document.file_name} was uploaded and is being processed.`,
    link: `/documents/${document.id}`,
  });

  res.status(201).json({ success: true, data: { document }, message: 'Document uploaded, processing started' });
});

// GET /api/documents?page=&limit=&q=&type=&category=&tag=&tags=a,b&tagMode=all|any&from=&to=&sort=
const listDocuments = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const page = Math.max(Number(req.query.page) || 1, 1);
  const offset = (page - 1) * limit;

  const filters = parseDocumentFilters(req.query);
  const { documents, total } = await documentModel.listDocumentsByUser(req.user.id, {
    limit,
    offset,
    filters,
    sort: req.query.sort,
  });

  res.json({
    success: true,
    data: { documents, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
    message: 'Success',
  });
});

// GET /api/documents/:id
const getDocument = asyncHandler(async (req, res) => {
  const document = await documentModel.getDocumentById(req.params.id, req.user.id);
  if (!document) throw new ApiError(404, 'Document not found');

  let downloadUrl = null;
  if (document.status === 'ready' || document.status === 'processing') {
    downloadUrl = await storageService.getSignedDownloadUrl(document.storage_key);
  }

  document.tags = await documentModel.getTags(document.id);

  const rawChunks = await documentModel.getDocumentChunks(document.id);
  const pagesMap = {};
  for (const c of rawChunks) {
    const pNum = c.page_number || 1;
    if (!pagesMap[pNum]) {
      pagesMap[pNum] = { pageNumber: pNum, sections: [], text: '', chunks: [] };
    }
    pagesMap[pNum].chunks.push({
      id: c.id,
      chunkIndex: c.chunk_index,
      pageNumber: c.page_number,
      section: c.section,
      text: c.chunk_text,
    });
    if (c.section && !pagesMap[pNum].sections.includes(c.section)) {
      pagesMap[pNum].sections.push(c.section);
    }
    pagesMap[pNum].text += (pagesMap[pNum].text ? '\n\n' : '') + (c.chunk_text || '');
  }
  const pages = Object.values(pagesMap).sort((a, b) => a.pageNumber - b.pageNumber);
  document.pages = pages;
  document.totalPages = pages.length;

  res.json({ success: true, data: { document, downloadUrl }, message: 'Success' });
});

// DELETE /api/documents/:id
const deleteDocument = asyncHandler(async (req, res) => {
  const deleted = await documentModel.deleteDocument(req.params.id, req.user.id);
  if (!deleted) throw new ApiError(404, 'Document not found');

  // document_chunks cascade-delete via FK ON DELETE CASCADE.
  await storageService.deleteFile(deleted.storage_key);

  res.json({ success: true, data: {}, message: 'Document deleted' });
});


/* ------------------------------ categories & tags ------------------------------ */

// GET /api/documents/categories
const listCategories = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { categories: documentModel.CATEGORIES }, message: 'Success' });
});

// GET /api/documents/tags
const listTags = asyncHandler(async (req, res) => {
  const tags = await documentModel.listUserTags(req.user.id);
  res.json({ success: true, data: { tags }, message: 'Success' });
});

// PUT /api/documents/:id/category  { category }
const updateCategory = asyncHandler(async (req, res) => {
  const { category } = req.body;
  if (!documentModel.CATEGORIES.includes(category)) {
    throw new ApiError(400, `category must be one of: ${documentModel.CATEGORIES.join(', ')}`);
  }
  const updated = await documentModel.setCategory(req.params.id, req.user.id, category);
  if (!updated) throw new ApiError(404, 'Document not found');
  res.json({ success: true, data: updated, message: 'Category updated' });
});

// POST /api/documents/:id/tags  { tag }
const addDocumentTag = asyncHandler(async (req, res) => {
  const tag = normalizeTag(req.body.tag);
  const tags = await documentModel.addTag(req.params.id, req.user.id, tag);
  if (!tags) throw new ApiError(404, 'Document not found');
  res.status(201).json({ success: true, data: { tags }, message: 'Tag added' });
});

// DELETE /api/documents/:id/tags/:tag
const removeDocumentTag = asyncHandler(async (req, res) => {
  const tags = await documentModel.removeTag(req.params.id, req.user.id, String(req.params.tag).toLowerCase());
  if (!tags) throw new ApiError(404, 'Document not found');
  res.json({ success: true, data: { tags }, message: 'Tag removed' });
});

// POST /api/documents/:id/reprocess  (retry a failed document / re-embed after a model change)
const reprocessDocument = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  if (document.status === 'processing') throw new ApiError(409, 'This document is already being processed.');
  if (document.current_version > 1) reindexDocument(document.id);
  else processDocument(document.id);
  res.status(202).json({ success: true, data: {}, message: 'Processing started' });
});

/* ------------------------------ versions ------------------------------ */

// GET /api/documents/:id/versions
const listVersions = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  // Documents processed before versioning get their original version created lazily.
  if (document.status === 'ready') await versionService.ensureCurrentVersion(document);
  const versions = await versionService.listVersions(document.id);
  res.json({ success: true, data: { versions, currentVersion: document.current_version }, message: 'Success' });
});

// GET /api/documents/:id/versions/compare?from=1&to=2
const compareVersions = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  const result = await versionService.compareVersions(
    document.id,
    parseVersionNumber(req.query.from),
    parseVersionNumber(req.query.to)
  );
  res.json({ success: true, data: result, message: 'Success' });
});

// GET /api/documents/:id/versions/:n
const getVersion = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  const version = await versionService.getVersion(document.id, parseVersionNumber(req.params.n));
  if (!version) throw new ApiError(404, 'Version not found');
  res.json({ success: true, data: { version }, message: 'Success' });
});

// GET /api/documents/:id/versions/:n/download  (plain-text download of that version)
const downloadVersion = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  const n = parseVersionNumber(req.params.n);
  const version = await versionService.getVersion(document.id, n);
  if (!version) throw new ApiError(404, 'Version not found');
  const base = document.file_name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_') || 'document';
  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Disposition': `attachment; filename="${base}-v${n}.txt"`,
  });
  res.send(version.content_text);
});

// POST /api/documents/:id/versions/:n/restore  -> creates a new version with that text
const restoreVersion = asyncHandler(async (req, res) => {
  const document = await requireDocument(req);
  const version = await versionService.restoreVersion({
    documentId: document.id,
    userId: req.user.id,
    versionNumber: parseVersionNumber(req.params.n),
  });
  res.status(201).json({
    success: true,
    data: { version: { id: version.id, version_number: version.version_number } },
    message: `Restored. Created version ${version.version_number}.`,
  });
});

/* ------------------------------ AI edits ------------------------------ */

const MAX_INSTRUCTION_CHARS = 1000;

// POST /api/documents/:id/edit/preview  { instruction }
// Generates suggested changes. The document is NOT modified.
const previewEdit = asyncHandler(async (req, res) => {
  const instruction = typeof req.body.instruction === 'string' ? req.body.instruction.trim() : '';
  if (!instruction) throw new ApiError(400, 'instruction is required');
  if (instruction.length > MAX_INSTRUCTION_CHARS) {
    throw new ApiError(400, `instruction must be at most ${MAX_INSTRUCTION_CHARS} characters`);
  }

  const document = await requireDocument(req);
  if (document.status !== 'ready') throw new ApiError(409, 'This document is not ready to edit yet.');

  await assertCanUseAI(req.user.id);
  const proposal = await createEditProposal({ document, userId: req.user.id, instruction });
  res.status(201).json({ success: true, data: { proposal }, message: 'Suggested changes ready' });
});

/** Shared with the chat endpoint: generate + store a proposal. */
async function createEditProposal({ document, userId, instruction, onProgress, signal }) {
  const base = await versionService.ensureCurrentVersion(document);
  const { changes, note } = await generateEditProposal({
    text: base.content_text,
    instruction,
    onProgress,
    signal,
  });
  const row = await versionService.createProposal({
    documentId: document.id,
    userId,
    instruction,
    baseVersion: base.version_number,
    changes,
    note,
  });
  await logUsage({ userId, requestType: 'edit', tokensUsed: 0 });
  return row;
}

// GET /api/documents/:id/edits/:proposalId
const getEditProposal = asyncHandler(async (req, res) => {
  if (!UUID_RE.test(req.params.proposalId)) throw new ApiError(400, 'Invalid id');
  const document = await requireDocument(req);
  const proposal = await versionService.getProposal(document.id, req.user.id, req.params.proposalId);
  if (!proposal) throw new ApiError(404, 'Suggestion not found');
  res.json({ success: true, data: { proposal, currentVersion: document.current_version }, message: 'Success' });
});

// POST /api/documents/:id/edits/:proposalId/apply  { acceptedIndexes? }
const applyEdit = asyncHandler(async (req, res) => {
  if (!UUID_RE.test(req.params.proposalId)) throw new ApiError(400, 'Invalid id');
  const { acceptedIndexes } = req.body;
  if (
    acceptedIndexes !== undefined &&
    !(Array.isArray(acceptedIndexes) && acceptedIndexes.every((i) => Number.isInteger(i) && i >= 0))
  ) {
    throw new ApiError(400, 'acceptedIndexes must be an array of paragraph numbers');
  }
  const document = await requireDocument(req);
  const version = await versionService.applyProposal({
    documentId: document.id,
    userId: req.user.id,
    proposalId: req.params.proposalId,
    acceptedIndexes,
  });
  notify(req.user.id, { type: 'document_updated', title: 'Document updated', message: `${document.file_name}: version ${version.version_number} created.`, link: `/documents/${document.id}` });
  res.json({
    success: true,
    data: { version: { id: version.id, version_number: version.version_number } },
    message: `Changes applied. Created version ${version.version_number}.`,
  });
});

// POST /api/documents/:id/edits/:proposalId/cancel
const cancelEdit = asyncHandler(async (req, res) => {
  if (!UUID_RE.test(req.params.proposalId)) throw new ApiError(400, 'Invalid id');
  const document = await requireDocument(req);
  await versionService.cancelProposal(document.id, req.user.id, req.params.proposalId);
  res.json({ success: true, data: {}, message: 'Suggestion cancelled' });
});

module.exports = {
  uploadDocument,
  listDocuments,
  getDocument,
  deleteDocument,
  listCategories,
  listTags,
  updateCategory,
  addDocumentTag,
  removeDocumentTag,
  reprocessDocument,
  listVersions,
  compareVersions,
  getVersion,
  downloadVersion,
  restoreVersion,
  previewEdit,
  getEditProposal,
  applyEdit,
  cancelEdit,
  createEditProposal,
  parseDocumentFilters,
};
