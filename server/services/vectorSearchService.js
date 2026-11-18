
const { query } = require("../config/db");
const {
  generateQueryEmbedding,
} = require("./geminiEmbeddingService");

const TOP_K = Number(process.env.TOP_K) || 6;
const MIN_SIMILARITY = Number(process.env.MIN_SIMILARITY) || 0.25;

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "he",
  "in", "is", "it", "its", "of", "on", "that", "the", "to", "was", "were", "will",
  "with", "what", "when", "where", "which", "who", "whom", "whose", "why", "how",
  "tell", "me", "about", "explain", "describe", "show", "give", "list", "can", "you",
  "please", "does", "do", "did", "i", "my", "we", "our", "your",
  "mysql", "sql", "database", "guide", "pdf", "document", "file",
  "lang", "language", "notes"
]);

function extractKeywords(text) {
  if (!text) return [];

  const rawWords = String(text)
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length >= 2);

  const filtered = rawWords.filter((word) => !STOP_WORDS.has(word));
  const words = filtered.length > 0 ? filtered : rawWords;

  const result = [];

  for (const word of words) {
    result.push(word);

    if (word.endsWith("ing") && word.length > 5) {
      result.push(word.slice(0, -3));
    }

    if (word.endsWith("es") && word.length > 4) {
      result.push(word.slice(0, -2));
    }

    if (
      word.endsWith("s") &&
      !word.endsWith("ss") &&
      word.length > 3
    ) {
      result.push(word.slice(0, -1));
    }
  }

  const unique = [...new Set(result)];

  if (words.length >= 2) {
    unique.unshift(`${words[0]} ${words[1]}`);
  }

  return unique;
}

async function searchUserDocuments({
  userId,
  questionText,
  topK = TOP_K,
  documentId = null,
  documentIds = [],
}) {
  if (!userId) {
    throw new Error("userId is required");
  }

  if (!questionText || !questionText.trim()) {
    return [];
  }

  const ids = [
    ...new Set([
      ...(documentIds || []),
      ...(documentId ? [documentId] : []),
    ]),
  ];

  const keywords = extractKeywords(questionText);

  // Generate the query vector in Gemini's embedding space.
  const embedding = await generateQueryEmbedding(questionText);

  if (
    !Array.isArray(embedding) ||
    embedding.length !== 768 ||
    !embedding.every(Number.isFinite)
  ) {
    throw new Error("Failed to generate valid Gemini query embedding");
  }

  const vectorLiteral = `[${embedding.join(",")}]`;

  const kwPatterns =
    keywords.length > 0
      ? keywords.map((keyword) => `%${keyword}%`)
      : ["%__none__%"];

  const params = [userId, vectorLiteral, kwPatterns];

  let documentFilter = "";

  if (ids.length > 0) {
    params.push(ids);
    documentFilter = `AND dc.document_id = ANY($${params.length}::uuid[])`;
  }

  const perDoc =
    ids.length > 1
      ? Math.max(2, Math.ceil(topK / ids.length))
      : topK;

  params.push(perDoc);
  const perDocParam = params.length;

  params.push(topK);
  const topKParam = params.length;

  const { rows } = await query(
    `
    SELECT * FROM (
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_text,
        dc.chunk_index,
        dc.page_number,
        dc.section,
        d.file_name,

        1 - (dc.embedding_gemini <=> $2::vector) AS similarity,

        (
          (1 - (dc.embedding_gemini <=> $2::vector)) +
          (
            CASE
              WHEN dc.section ILIKE ANY($3) THEN 2.0
              ELSE 0
            END +
            CASE
              WHEN dc.chunk_text ILIKE ANY($3) THEN 1.0
              ELSE 0
            END
          )
        ) AS hybrid_score,

        ROW_NUMBER() OVER (
          PARTITION BY dc.document_id
          ORDER BY (
            (1 - (dc.embedding_gemini <=> $2::vector)) +
            (
              CASE
                WHEN dc.section ILIKE ANY($3) THEN 2.0
                ELSE 0
              END +
              CASE
                WHEN dc.chunk_text ILIKE ANY($3) THEN 1.0
                ELSE 0
              END
            )
          ) DESC
        ) AS doc_rank

      FROM document_chunks dc

      JOIN documents d
        ON d.id = dc.document_id

      WHERE dc.user_id = $1
        AND d.status = 'ready'
        AND dc.embedding_gemini IS NOT NULL
        ${documentFilter}

        AND (
          (1 - (dc.embedding_gemini <=> $2::vector) >= 0.20)
          OR dc.chunk_text ILIKE ANY($3)
          OR dc.section ILIKE ANY($3)
        )
    ) ranked

    WHERE doc_rank <= $${perDocParam}

    ORDER BY hybrid_score DESC

    LIMIT $${topKParam}
    `,
    params
  );

  if (rows.length > 0) {
    return rows.map((row) => ({
      ...row,
      similarity: Number(row.similarity),
    }));
  }

  // Keyword fallback when semantic search returns no matching chunks.
  if (ids.length > 0) {
    const { rows: fallbackRows } = await query(
      `
      SELECT
        dc.id,
        dc.document_id,
        dc.chunk_text,
        dc.chunk_index,
        dc.page_number,
        dc.section,
        d.file_name,
        0.5 AS similarity

      FROM document_chunks dc

      JOIN documents d
        ON d.id = dc.document_id

      WHERE dc.user_id = $1
        AND dc.document_id = ANY($2::uuid[])
        AND d.status = 'ready'
        AND dc.embedding_gemini IS NOT NULL

      ORDER BY (
        CASE
          WHEN dc.section ILIKE ANY($4) THEN 4
          ELSE 0
        END +
        CASE
          WHEN dc.chunk_text ILIKE ANY($4) THEN 2
          ELSE 0
        END
      ) DESC, dc.chunk_index ASC

      LIMIT $3
      `,
      [userId, ids, topK, kwPatterns]
    );

    if (fallbackRows.length > 0) {
      return fallbackRows.map((row) => ({
        ...row,
        similarity: Number(row.similarity),
      }));
    }
  }

  return [];
}

async function countReadyDocuments(userId, documentIds = []) {
  const params = [userId];

  let filter = "";

  if (documentIds.length > 0) {
    params.push(documentIds);
    filter = "AND id = ANY($2::uuid[])";
  }

  const { rows } = await query(
    `
    SELECT COUNT(*)::int AS n
    FROM documents
    WHERE user_id = $1
      AND status = 'ready'
      ${filter}
    `,
    params
  );

  return rows[0].n;
}

async function filterOwnedDocumentIds(userId, documentIds = []) {
  if (!documentIds.length) {
    return [];
  }

  const { rows } = await query(
    `
    SELECT id
    FROM documents
    WHERE user_id = $1
      AND id = ANY($2::uuid[])
    `,
    [userId, documentIds]
  );

  return rows.map((row) => row.id);
}

module.exports = {
  searchUserDocuments,
  countReadyDocuments,
  filterOwnedDocumentIds,
};
