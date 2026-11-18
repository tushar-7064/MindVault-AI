const { query, pool } = require("../config/db");
const {
  generateDocumentEmbedding,
} = require("../services/geminiEmbeddingService");

async function backfill() {
  try {
    console.log("\n========== GEMINI EMBEDDING BACKFILL ==========\n");

    const { rows: chunks } = await query(`
      SELECT id, chunk_text
      FROM document_chunks
      WHERE embedding_gemini IS NULL
      ORDER BY created_at ASC, chunk_index ASC
    `);

    console.log("Chunks requiring Gemini embeddings:", chunks.length);

    let completed = 0;

    for (const chunk of chunks) {
      if (!chunk.chunk_text || !chunk.chunk_text.trim()) {
        throw new Error(`Empty chunk text found for ID: ${chunk.id}`);
      }

      const embedding = await generateDocumentEmbedding(chunk.chunk_text);
      const vectorLiteral = `[${embedding.join(",")}]`;

      const result = await query(
        `
        UPDATE document_chunks
        SET embedding_gemini = $1::vector
        WHERE id = $2
          AND embedding_gemini IS NULL
        `,
        [vectorLiteral, chunk.id]
      );

      if (result.rowCount !== 1) {
        throw new Error(`Could not save Gemini embedding for chunk: ${chunk.id}`);
      }

      completed++;
      console.log(`Progress: ${completed}/${chunks.length}`);
    }

    const { rows: verification } = await query(`
      SELECT
        COUNT(*)::int AS total_chunks,
        COUNT(embedding_gemini)::int AS gemini_embeddings,
        COUNT(embedding)::int AS legacy_embeddings
      FROM document_chunks
    `);

    console.log("\n========== VERIFICATION ==========");
    console.log(verification[0]);

    if (
      verification[0].total_chunks !==
      verification[0].gemini_embeddings
    ) {
      throw new Error("Backfill incomplete. Some Gemini embeddings are missing.");
    }

    console.log("\nGemini backfill completed successfully.");
  } catch (error) {
    console.error("\nBackfill failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

backfill();
