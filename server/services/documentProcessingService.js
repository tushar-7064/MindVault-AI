
/**
 * Orchestrates the full RAG ingestion pipeline for one document:
 * storage -> text extraction (+ OCR when needed) -> cleaning -> chunking
 * -> embeddings -> pgvector.
 *
 * Both legacy Ollama and Gemini embeddings are stored separately.
 */

const { pool, query } = require("../config/db");
const { downloadFile } = require("./storageService");
const { extractDocument } = require("./textExtractionService");
const { chunkPages } = require("../utils/chunkText");
const { generateEmbeddings } = require("./aiService");
const {
  generateDocumentEmbeddings,
} = require("./geminiEmbeddingService");
const { notify } = require("../models/notificationModel");

const EMBEDDING_DIMENSIONS =
  Number(process.env.EMBEDDING_DIMENSIONS) || 768;

const GEMINI_DIMENSIONS = 768;
const EMBED_BATCH_SIZE = 5;

async function setStage(documentId, stage) {
  await query(
    `UPDATE documents SET processing_stage = $2 WHERE id = $1`,
    [documentId, stage]
  );
}

/**
 * Chunk -> generate embeddings -> store atomically -> mark ready.
 */
async function indexPages(doc, pages, { ocrUsed = false } = {}) {
  const chunks = chunkPages(pages);

  if (!chunks || chunks.length === 0) {
    throw new Error("Document produced zero chunks");
  }

  await setStage(doc.id, "embedding");

  const embedded = [];

  for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
    const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
    const texts = batch.map((chunk) => chunk.text);

    // Generate both embeddings independently.
    const [legacyEmbeddings, geminiEmbeddings] = await Promise.all([
      generateEmbeddings(texts),
      generateDocumentEmbeddings(texts),
    ]);

    if (
      !Array.isArray(legacyEmbeddings) ||
      legacyEmbeddings.length !== batch.length
    ) {
      throw new Error("Legacy embedding count does not match chunk count");
    }

    if (
      !Array.isArray(geminiEmbeddings) ||
      geminiEmbeddings.length !== batch.length
    ) {
      throw new Error("Gemini embedding count does not match chunk count");
    }

    batch.forEach((chunk, k) => {
      const embedding = legacyEmbeddings[k];
      const geminiEmbedding = geminiEmbeddings[k];

      if (
        !Array.isArray(embedding) ||
        embedding.length !== EMBEDDING_DIMENSIONS ||
        !embedding.every(Number.isFinite)
      ) {
        throw new Error(
          `Invalid legacy embedding for chunk ${chunk.index}`
        );
      }

      if (
        !Array.isArray(geminiEmbedding) ||
        geminiEmbedding.length !== GEMINI_DIMENSIONS ||
        !geminiEmbedding.every(Number.isFinite)
      ) {
        throw new Error(
          `Invalid Gemini embedding for chunk ${chunk.index}`
        );
      }

      embedded.push({
        ...chunk,
        embedding,
        geminiEmbedding,
      });
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `DELETE FROM document_chunks WHERE document_id = $1`,
      [doc.id]
    );

    for (const chunk of embedded) {
      await client.query(
        `INSERT INTO document_chunks
          (
            document_id,
            user_id,
            chunk_text,
            embedding,
            embedding_gemini,
            chunk_index,
            token_count,
            page_number,
            section
          )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          doc.id,
          doc.user_id,
          chunk.text,
          `[${chunk.embedding.join(",")}]`,
          `[${chunk.geminiEmbedding.join(",")}]`,
          chunk.index,
          chunk.tokenCount,
          chunk.pageNumber,
          chunk.section,
        ]
      );
    }

    await client.query(
      `UPDATE documents
          SET status = 'ready',
              chunk_count = $2,
              error_message = NULL,
              processing_stage = NULL,
              ocr_used = $3
        WHERE id = $1`,
      [doc.id, embedded.length, ocrUsed]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return embedded.length;
}

async function markFailed(documentId, err) {
  console.error(
    `Document processing failed for ${documentId}:`,
    err
  );

  try {
    const { rows } = await query(
      `UPDATE documents
          SET status = 'failed',
              processing_stage = NULL,
              error_message = $2
        WHERE id = $1
        RETURNING user_id, file_name`,
      [documentId, err.message || "Unknown processing error"]
    );

    if (rows[0]) {
      notify(rows[0].user_id, {
        type: "processing_failed",
        title: "Processing failed",
        message: `${rows[0].file_name}: ${
          err.message || "Unknown error"
        }`.slice(0, 300),
        link: `/documents/${documentId}`,
      });
    }
  } catch (dbError) {
    console.error(
      "Failed to update document error status:",
      dbError
    );
  }
}

async function processDocument(documentId) {
  try {
    console.log(`Starting document processing: ${documentId}`);

    await query(
      `UPDATE documents
          SET status = 'processing',
              processing_stage = 'extracting',
              error_message = NULL
        WHERE id = $1`,
      [documentId]
    );

    const { rows } = await query(
      `SELECT * FROM documents WHERE id = $1`,
      [documentId]
    );

    const doc = rows[0];

    if (!doc) {
      throw new Error("Document not found");
    }

    notify(doc.user_id, {
      type: "processing_started",
      title: "Processing started",
      message: doc.file_name,
      link: `/documents/${doc.id}`,
    });

    const buffer = await downloadFile(doc.storage_key);

    if (!buffer || buffer.length === 0) {
      throw new Error("Downloaded document is empty");
    }

    const { pages, ocrUsed } = await extractDocument(
      buffer,
      doc.file_type,
      {
        onStage: (stage) =>
          setStage(documentId, stage).catch(() => {}),
      }
    );

    const fullText = pages
      .map((page) => page.text)
      .join("\n\n");

    if (!fullText || fullText.trim().length < 10) {
      throw new Error("No extractable text found in document");
    }

    // Version 1 = original extraction. Never overwritten.
    await query(
      `INSERT INTO document_versions
        (
          document_id,
          version_number,
          content_text,
          source,
          change_summary,
          created_by
        )
       VALUES ($1, 1, $2, 'original', 'Original upload', $3)
       ON CONFLICT (document_id, version_number) DO NOTHING`,
      [documentId, fullText, doc.user_id]
    );

    const count = await indexPages(doc, pages, { ocrUsed });

    console.log(
      `Document processing completed: ${doc.file_name} (${count} chunks${
        ocrUsed ? ", OCR" : ""
      })`
    );

    if (ocrUsed) {
      notify(doc.user_id, {
        type: "ocr_completed",
        title: "OCR completed",
        message: `Text was recognised in ${doc.file_name}.`,
        link: `/documents/${doc.id}`,
      });
    }

    notify(doc.user_id, {
      type: "processing_completed",
      title: "Document ready",
      message: `${doc.file_name} is ready for questions.`,
      link: `/documents/${doc.id}`,
    });
  } catch (err) {
    await markFailed(documentId, err);
  }
}

/**
 * Re-embed a document from its current version's text.
 */
async function reindexDocument(documentId) {
  try {
    await query(
      `UPDATE documents
          SET status = 'processing',
              processing_stage = 'embedding',
              error_message = NULL
        WHERE id = $1`,
      [documentId]
    );

    const { rows } = await query(
      `SELECT d.*, v.content_text
         FROM documents d
         JOIN document_versions v
           ON v.document_id = d.id
          AND v.version_number = d.current_version
        WHERE d.id = $1`,
      [documentId]
    );

    const doc = rows[0];

    if (!doc) {
      throw new Error("Document version not found");
    }

    await indexPages(
      doc,
      [{ page: null, text: doc.content_text }],
      { ocrUsed: doc.ocr_used }
    );
  } catch (err) {
    await markFailed(documentId, err);
  }
}

module.exports = {
  processDocument,
  reindexDocument,
};
