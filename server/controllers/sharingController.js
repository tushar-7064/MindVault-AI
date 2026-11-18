const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { query } = require('../config/db');
const documentModel = require('../models/documentModel');
const storageService = require('../services/storageService');
const versionService = require('../services/documentVersionService');
const { notify } = require('../models/notificationModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_SHARED_TEXT = 200000;

const requireUuid = (v, n = 'id') => { if (!UUID_RE.test(String(v))) throw new ApiError(400, `Invalid ${n}`); };

/** Owner-only: the document must belong to the caller. */
async function requireOwnedDocument(req) {
  requireUuid(req.params.id);
  const doc = await documentModel.getDocumentById(req.params.id, req.user.id);
  if (!doc) throw new ApiError(404, 'Document not found');
  return doc;
}

// POST /api/documents/:id/shares { email }
const shareDocument = asyncHandler(async (req, res) => {
  const doc = await requireOwnedDocument(req);
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new ApiError(400, 'Enter a valid email address.');
  if (email === String(req.user.email || '').toLowerCase()) throw new ApiError(400, 'You already own this document.');

  const { rows: users } = await query(`SELECT id, name, email FROM users WHERE lower(email) = $1`, [email]);
  if (!users[0]) throw new ApiError(404, 'No MindVault AI account exists for that email. Ask them to sign up first.');

  const { rows } = await query(
    `INSERT INTO document_shares (document_id, owner_id, shared_with_id, permission)
     VALUES ($1, $2, $3, 'view')
     ON CONFLICT (document_id, shared_with_id) WHERE revoked_at IS NULL DO NOTHING
     RETURNING id, created_at`,
    [doc.id, req.user.id, users[0].id]
  );
  if (!rows[0]) throw new ApiError(409, 'This document is already shared with that user.');

  notify(users[0].id, {
    type: 'document_shared',
    title: 'A document was shared with you',
    message: `${req.user.name || req.user.email} shared "${doc.file_name}" (view only).`,
    link: `/shared/${doc.id}`,
  });

  res.status(201).json({
    success: true,
    data: { share: { id: rows[0].id, email: users[0].email, name: users[0].name, permission: 'view', created_at: rows[0].created_at } },
    message: 'Document shared',
  });
});

// GET /api/documents/:id/shares
const listShares = asyncHandler(async (req, res) => {
  const doc = await requireOwnedDocument(req);
  const { rows } = await query(
    `SELECT s.id, s.permission, s.created_at, u.email, u.name
       FROM document_shares s JOIN users u ON u.id = s.shared_with_id
      WHERE s.document_id = $1 AND s.owner_id = $2 AND s.revoked_at IS NULL
      ORDER BY s.created_at DESC`,
    [doc.id, req.user.id]
  );
  res.json({ success: true, data: { shares: rows }, message: 'Success' });
});

// DELETE /api/documents/:id/shares/:shareId  -> revoke access
const revokeShare = asyncHandler(async (req, res) => {
  const doc = await requireOwnedDocument(req);
  requireUuid(req.params.shareId, 'shareId');
  const { rows } = await query(
    `UPDATE document_shares SET revoked_at = now()
      WHERE id = $1 AND document_id = $2 AND owner_id = $3 AND revoked_at IS NULL RETURNING shared_with_id`,
    [req.params.shareId, doc.id, req.user.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Share not found');
  res.json({ success: true, data: {}, message: 'Access revoked' });
});

// GET /api/shared  -> documents other people shared with me
const listSharedWithMe = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT d.id, d.file_name, d.file_type, d.file_size, d.category, s.created_at AS shared_at,
            u.name AS owner_name, u.email AS owner_email
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = s.owner_id
      WHERE s.shared_with_id = $1 AND s.revoked_at IS NULL
      ORDER BY s.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, data: { documents: rows }, message: 'Success' });
});

// GET /api/shared/:id  -> view one shared document (read-only: details, text, download link)
const viewShared = asyncHandler(async (req, res) => {
  requireUuid(req.params.id);
  const { rows } = await query(
    `SELECT d.*, u.name AS owner_name, u.email AS owner_email
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = s.owner_id
      WHERE s.document_id = $1 AND s.shared_with_id = $2 AND s.revoked_at IS NULL`,
    [req.params.id, req.user.id]
  );
  const doc = rows[0];
  if (!doc) throw new ApiError(404, 'Document not found'); // same answer whether it exists or not
  if (doc.status !== 'ready') throw new ApiError(409, 'This document is still being processed.');

  const version = await versionService.getVersion(doc.id, doc.current_version || 1);
  const downloadUrl = await storageService.getSignedDownloadUrl(doc.storage_key, 300);

  res.json({
    success: true,
    data: {
      document: {
        id: doc.id, file_name: doc.file_name, file_type: doc.file_type, file_size: doc.file_size,
        category: doc.category, created_at: doc.created_at, owner_name: doc.owner_name, owner_email: doc.owner_email,
      },
      text: version ? version.content_text.slice(0, MAX_SHARED_TEXT) : null,
      truncated: version ? version.content_text.length > MAX_SHARED_TEXT : false,
      downloadUrl,
    },
    message: 'Success',
  });
});

module.exports = { shareDocument, listShares, revokeShare, listSharedWithMe, viewShared };
