const { query, pool } = require("../config/db");

async function migrate() {
  try {
    console.log("Adding Gemini embedding column...");

    await query(`
      ALTER TABLE document_chunks
      ADD COLUMN IF NOT EXISTS embedding_gemini vector(768)
    `);

    console.log("Creating Gemini vector index...");

    await query(`
      CREATE INDEX IF NOT EXISTS idx_chunks_embedding_gemini
      ON document_chunks
      USING hnsw (embedding_gemini vector_cosine_ops)
    `);

    const result = await query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'document_chunks'
        AND column_name IN ('embedding', 'embedding_gemini')
      ORDER BY column_name
    `);

    console.log("Verified columns:", result.rows);
    console.log("Gemini database migration successful.");
  } catch (error) {
    console.error("Migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
