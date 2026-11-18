const { asyncHandler, ApiError } = require("../middleware/errorHandler");
const { query } = require("../config/db");
const { compareDocuments } = require("../services/aiService");
const { blockDiff, diffStats, diffWordStats } = require("../utils/diff");
const { assertCanUseAI } = require("../services/limitService");
const { logUsage } = require("../models/usageModel");

const compareTwoDocuments = asyncHandler(async (req, res) => {
  const userId = req.user.id;

  const { documentAId, documentBId } = req.body;

  // Validate document IDs
  if (!documentAId || !documentBId) {
    throw new ApiError(
      400,
      "documentAId and documentBId are required"
    );
  }

  // Same document cannot be compared with itself
  if (String(documentAId) === String(documentBId)) {
    throw new ApiError(
      400,
      "Please select two different documents"
    );
  }

  // Get both documents belonging to the logged-in user
  const documentsResult = await query(
    `
    SELECT
      id,
      file_name,
      file_type,
      file_size,
      status
    FROM documents
    WHERE user_id = $1
      AND id IN ($2, $3)
    `,
    [userId, documentAId, documentBId]
  );

  if (documentsResult.rows.length !== 2) {
    throw new ApiError(
      404,
      "One or both documents were not found"
    );
  }

  const documentA = documentsResult.rows.find(
    (doc) => String(doc.id) === String(documentAId)
  );

  const documentB = documentsResult.rows.find(
    (doc) => String(doc.id) === String(documentBId)
  );

  if (!documentA || !documentB) {
    throw new ApiError(
      404,
      "One or both documents were not found"
    );
  }

  // Both documents must be processed
  if (
    documentA.status !== "ready" ||
    documentB.status !== "ready"
  ) {
    throw new ApiError(
      400,
      "Both documents must be ready before comparison"
    );
  }

  // Get all chunks from Document A
  const chunksAResult = await query(
    `
    SELECT
      chunk_text,
      chunk_index,
      page_number,
      section
    FROM document_chunks
    WHERE document_id = $1
      AND user_id = $2
    ORDER BY chunk_index ASC
    `,
    [documentAId, userId]
  );

  // Get all chunks from Document B
  const chunksBResult = await query(
    `
    SELECT
      chunk_text,
      chunk_index,
      page_number,
      section
    FROM document_chunks
    WHERE document_id = $1
      AND user_id = $2
    ORDER BY chunk_index ASC
    `,
    [documentBId, userId]
  );

  if (chunksAResult.rows.length === 0) {
    throw new ApiError(
      400,
      `${documentA.file_name} has no processed text`
    );
  }

  if (chunksBResult.rows.length === 0) {
    throw new ApiError(
      400,
      `${documentB.file_name} has no processed text`
    );
  }

  // Rebuild complete document text
  const documentAText = chunksAResult.rows
    .map((row) => row.chunk_text)
    .join("\n\n");

  const documentBText = chunksBResult.rows
    .map((row) => row.chunk_text)
    .join("\n\n");

  /*
   * Limit text sent to the local LLM.
   *
   * This prevents very large documents from making
   * Qwen extremely slow or exceeding context limits.
   */
  const MAX_DOCUMENT_CHARS = 14000;

  const trimmedDocumentAText =
    documentAText.length > MAX_DOCUMENT_CHARS
      ? documentAText.slice(0, MAX_DOCUMENT_CHARS) +
        "\n\n[Document A truncated for comparison]"
      : documentAText;

  const trimmedDocumentBText =
    documentBText.length > MAX_DOCUMENT_CHARS
      ? documentBText.slice(0, MAX_DOCUMENT_CHARS) +
        "\n\n[Document B truncated for comparison]"
      : documentBText;

  await assertCanUseAI(userId);

  // Paragraph-level diff (added / removed / modified) computed from the real text
  const blocks = blockDiff(documentAText, documentBText);

  const stats = diffStats(blocks);
  const wordStats = diffWordStats(blocks, documentAText, documentBText);

  let compResult = null;

  try {
    compResult = await compareDocuments({
      documentAName: documentA.file_name,
      documentAText: trimmedDocumentAText,
      documentBName: documentB.file_name,
      documentBText: trimmedDocumentBText,
      chunksA: chunksAResult.rows,
      chunksB: chunksBResult.rows,
    });
  } catch (aiError) {
    console.warn("AI comparison warning (falling back to diff summary):", aiError.message);

    const addedList = blocks
      .filter((b) => b.type === "added" && b.b)
      .slice(0, 4)
      .map((b) => `- Added: "${b.b.replace(/\s+/g, " ").slice(0, 140)}${b.b.length > 140 ? "..." : ""}"`)
      .join("\n");

    const removedList = blocks
      .filter((b) => b.type === "removed" && b.a)
      .slice(0, 4)
      .map((b) => `- Removed: "${b.a.replace(/\s+/g, " ").slice(0, 140)}${b.a.length > 140 ? "..." : ""}"`)
      .join("\n");

    const modifiedList = blocks
      .filter((b) => b.type === "modified" && b.a && b.b)
      .slice(0, 4)
      .map((b, i) => `- Item ${i + 1}: Modified text from "${b.a.replace(/\s+/g, " ").slice(0, 80)}..." to "${b.b.replace(/\s+/g, " ").slice(0, 80)}..."`)
      .join("\n");

    const fallbackMarkdown = `## Overall Difference
Direct content analysis between **${documentA.file_name}** and **${documentB.file_name}** identified **${stats.modified} modified**, **${stats.added} added**, and **${stats.removed} removed** paragraphs (${stats.unchanged} paragraphs remain unchanged).

## Added Information
${addedList || "None detected."}

## Removed Information
${removedList || "None detected."}

## Changed Information
${modifiedList || "None detected."}

## Same Information
${stats.unchanged > 0 ? `${stats.unchanged} paragraphs share identical wording across both documents.` : "No identical paragraphs found."}

## Summary
The two documents share common context with ${stats.modified + stats.added + stats.removed > 0 ? `${stats.modified + stats.added + stats.removed} distinct content updates detected.` : "identical content."} You can inspect the complete line-by-line and word-level breakdown in the Side-by-Side Differences view below.`;

    compResult = {
      analysis: {
        status: "success",
        relevanceStatus: "related",
        documentA: { title: documentA.file_name, mainTopic: documentA.file_name, summary: "Document processed." },
        documentB: { title: documentB.file_name, mainTopic: documentB.file_name, summary: "Document processed." },
        similarities: [],
        differences: [],
        uniqueToA: [],
        uniqueToB: [],
        limitations: [],
        conclusion: "Paragraph-level comparison complete.",
      },
      markdown: fallbackMarkdown,
    };
  }

  const analysis = compResult?.analysis || compResult;
  const comparison = compResult?.markdown || (typeof compResult === "string" ? compResult : "");

  await logUsage({ userId, requestType: "compare", tokensUsed: 0 });

  // Send result to frontend
  res.status(200).json({
    success: true,

    data: {
      documentA: {
        id: documentA.id,
        fileName: documentA.file_name,
        mainTopic: analysis.documentA?.mainTopic,
        summary: analysis.documentA?.summary,
      },

      documentB: {
        id: documentB.id,
        fileName: documentB.file_name,
        mainTopic: analysis.documentB?.mainTopic,
        summary: analysis.documentB?.summary,
      },

      relevanceStatus: analysis.relevanceStatus || "related",

      analysis,

      comparison,

      diff: { blocks, stats, wordStats },
    },

    message: "Documents compared successfully",
  });
});

module.exports = {
  compareTwoDocuments,
};