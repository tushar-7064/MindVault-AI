/**
 * Document versions + AI edit proposals.
 *
 * Rules:
 *  - Version 1 (the original extraction) is never changed or deleted.
 *  - Applying an edit or restoring creates a NEW version; nothing is overwritten.
 *  - Edit proposals only change a document when applied, and only if the
 *    document is still on the version the proposal was based on.
 */
const { pool, query } = require('../config/db');
const { ApiError } = require('../middleware/errorHandler');
const { downloadFile } = require('./storageService');
const { extractDocument } = require('./textExtractionService');
const { applyChanges } = require('./documentEditService');
const { blockDiff, diffStats, diffWordStats } = require('../utils/diff');
const { reindexDocument } = require('./documentProcessingService');

async function getVersion(documentId, versionNumber) {
  const { rows } = await query(
    `SELECT v.*, u.name AS created_by_name
       FROM document_versions v
       LEFT JOIN users u ON u.id = v.created_by
      WHERE v.document_id = $1 AND v.version_number = $2`,
    [documentId, versionNumber]
  );
  return rows[0] || null;
}

async function listVersions(documentId) {
  const { rows } = await query(
    `SELECT v.id, v.version_number, v.source, v.change_summary, v.created_at,
            v.previous_version_id, u.name AS created_by_name,
            length(v.content_text) AS char_count,
            (SELECT p.version_number FROM document_versions p WHERE p.id = v.previous_version_id) AS previous_version_number
       FROM document_versions v
       LEFT JOIN users u ON u.id = v.created_by
      WHERE v.document_id = $1
      ORDER BY v.version_number DESC`,
    [documentId]
  );
  return rows;
}

/**
 * Returns the document's current version row. Documents processed before
 * versioning existed get version 1 created from their stored file on first use.
 */
async function ensureCurrentVersion(doc) {
  let version = await getVersion(doc.id, doc.current_version || 1);
  if (version) return version;

  const buffer = await downloadFile(doc.storage_key);
  const { pages } = await extractDocument(buffer, doc.file_type);
  const text = pages.map((p) => p.text).join('\n\n');
  if (!text.trim()) throw new ApiError(422, 'This document has no text that can be edited.');

  await query(
    `INSERT INTO document_versions (document_id, version_number, content_text, source, change_summary, created_by)
     VALUES ($1, 1, $2, 'original', 'Original upload', $3)
     ON CONFLICT (document_id, version_number) DO NOTHING`,
    [doc.id, text, doc.user_id]
  );
  await query(`UPDATE documents SET current_version = 1 WHERE id = $1 AND current_version <> 1`, [doc.id]);
  return getVersion(doc.id, 1);
}

/* ------------------------------ proposals ------------------------------ */

async function createProposal({ documentId, userId, instruction, baseVersion, changes, note }) {
  const { rows } = await query(
    `INSERT INTO document_edit_proposals (document_id, user_id, instruction, base_version, changes, note)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6) RETURNING *`,
    [documentId, userId, instruction, baseVersion, JSON.stringify(changes), note || null]
  );
  return rows[0];
}

async function getProposal(documentId, userId, proposalId) {
  const { rows } = await query(
    `SELECT * FROM document_edit_proposals WHERE id = $1 AND document_id = $2 AND user_id = $3`,
    [proposalId, documentId, userId]
  );
  return rows[0] || null;
}

async function cancelProposal(documentId, userId, proposalId) {
  const { rows } = await query(
    `UPDATE document_edit_proposals
        SET status = 'cancelled', resolved_at = now()
      WHERE id = $1 AND document_id = $2 AND user_id = $3 AND status = 'pending'
      RETURNING *`,
    [proposalId, documentId, userId]
  );
  if (!rows[0]) throw new ApiError(409, 'This suggestion is no longer pending.');
  return rows[0];
}

/** Insert a new version row inside an open transaction and move the document to it. */
async function insertVersion(client, { doc, text, source, summary, userId, previousVersionId }) {
  const { rows: maxRows } = await client.query(
    `SELECT COALESCE(MAX(version_number), 0) AS max FROM document_versions WHERE document_id = $1`,
    [doc.id]
  );
  const next = maxRows[0].max + 1;
  const { rows } = await client.query(
    `INSERT INTO document_versions
       (document_id, version_number, content_text, source, change_summary, previous_version_id, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [doc.id, next, text, source, summary, previousVersionId, userId]
  );
  await client.query(`UPDATE documents SET current_version = $2 WHERE id = $1`, [doc.id, next]);
  return rows[0];
}

async function applyProposal({ documentId, userId, proposalId, acceptedIndexes }) {
  const client = await pool.connect();
  let created;
  try {
    await client.query('BEGIN');

    const { rows: docRows } = await client.query(
      `SELECT * FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [documentId, userId]
    );
    const doc = docRows[0];
    if (!doc) throw new ApiError(404, 'Document not found');

    const { rows: propRows } = await client.query(
      `SELECT * FROM document_edit_proposals WHERE id = $1 AND document_id = $2 AND user_id = $3 FOR UPDATE`,
      [proposalId, documentId, userId]
    );
    const proposal = propRows[0];
    if (!proposal) throw new ApiError(404, 'Suggestion not found');
    if (proposal.status !== 'pending') throw new ApiError(409, 'This suggestion was already applied or cancelled.');
    if (proposal.base_version !== doc.current_version) {
      throw new ApiError(409, 'The document changed since this suggestion was made. Please ask again.');
    }

    const { rows: baseRows } = await client.query(
      `SELECT * FROM document_versions WHERE document_id = $1 AND version_number = $2`,
      [documentId, proposal.base_version]
    );
    const base = baseRows[0];
    if (!base) throw new ApiError(409, 'The base version of this suggestion is missing.');

    const { text, applied } = applyChanges(base.content_text, proposal.changes, acceptedIndexes);
    if (applied === 0) throw new ApiError(422, 'None of the selected changes could be applied.');
    if (!text.trim()) throw new ApiError(422, 'Applying these changes would leave the document empty.');

    created = await insertVersion(client, {
      doc,
      text,
      source: 'ai_edit',
      summary: `${proposal.instruction} (${applied} change${applied > 1 ? 's' : ''})`.slice(0, 500),
      userId,
      previousVersionId: base.id,
    });

    await client.query(
      `UPDATE document_edit_proposals
          SET status = 'applied', result_version = $2, resolved_at = now()
        WHERE id = $1`,
      [proposalId, created.version_number]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  reindexDocument(documentId); // not awaited: chat/search switch to the new text when ready
  return created;
}

async function restoreVersion({ documentId, userId, versionNumber }) {
  const client = await pool.connect();
  let created;
  try {
    await client.query('BEGIN');

    const { rows: docRows } = await client.query(
      `SELECT * FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [documentId, userId]
    );
    const doc = docRows[0];
    if (!doc) throw new ApiError(404, 'Document not found');
    if (versionNumber === doc.current_version) throw new ApiError(409, 'That is already the current version.');

    const { rows: targetRows } = await client.query(
      `SELECT * FROM document_versions WHERE document_id = $1 AND version_number = $2`,
      [documentId, versionNumber]
    );
    const target = targetRows[0];
    if (!target) throw new ApiError(404, 'Version not found');

    const { rows: currentRows } = await client.query(
      `SELECT id FROM document_versions WHERE document_id = $1 AND version_number = $2`,
      [documentId, doc.current_version]
    );

    created = await insertVersion(client, {
      doc,
      text: target.content_text,
      source: 'restore',
      summary: `Restored version ${versionNumber}`,
      userId,
      previousVersionId: currentRows[0]?.id || target.id,
    });

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  reindexDocument(documentId);
  return created;
}

async function compareVersions(documentId, fromNumber, toNumber) {
  const [from, to] = await Promise.all([getVersion(documentId, fromNumber), getVersion(documentId, toNumber)]);
  if (!from || !to) throw new ApiError(404, 'Version not found');
  const blocks = blockDiff(from.content_text, to.content_text);
  return {
    from: { version: from.version_number, created_at: from.created_at },
    to: { version: to.version_number, created_at: to.created_at },
    blocks,
    stats: diffStats(blocks),
    wordStats: diffWordStats(blocks),
  };
}

module.exports = {
  getVersion,
  listVersions,
  ensureCurrentVersion,
  createProposal,
  getProposal,
  cancelProposal,
  applyProposal,
  restoreVersion,
  compareVersions,
};
