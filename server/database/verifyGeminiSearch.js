const { query, pool } = require("../config/db");

async function verify() {
  try {
    const result = await query(`
      SELECT
        COUNT(*)::int AS total_chunks,
        COUNT(embedding_gemini)::int AS gemini_vectors,
        COUNT(embedding)::int AS legacy_vectors,
        COUNT(*) FILTER (
          WHERE embedding_gemini IS NULL
        )::int AS missing_gemini_vectors
      FROM document_chunks
    `);

    console.table(result.rows);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

verify();
