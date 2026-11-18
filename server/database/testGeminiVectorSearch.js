const { query, pool } = require("../config/db");
const {
  searchUserDocuments,
} = require("../services/vectorSearchService");

async function testGeminiSearch() {
  try {
    console.log("\n========== GEMINI VECTOR SEARCH TEST ==========\n");

    const { rows } = await query(`
      SELECT
        d.id AS document_id,
        d.user_id,
        dc.chunk_text
      FROM documents d
      JOIN document_chunks dc
        ON dc.document_id = d.id
      WHERE d.status = 'ready'
        AND dc.embedding_gemini IS NOT NULL
        AND dc.chunk_text IS NOT NULL
        AND LENGTH(TRIM(dc.chunk_text)) > 0
      ORDER BY dc.created_at ASC
      LIMIT 1
    `);

    if (rows.length === 0) {
      throw new Error("No ready document with Gemini embeddings found.");
    }

    const document = rows[0];

    console.log("Ready document found: YES");
    console.log("Generating Gemini query embedding...");

    const results = await searchUserDocuments({
      userId: document.user_id,
      questionText: document.chunk_text.slice(0, 500),
      documentId: document.document_id,
      topK: 3,
    });

    console.log("\n========== SEARCH RESULTS ==========");
    console.log("Results found:", results.length);

    results.forEach((item, index) => {
      console.log(`\nResult ${index + 1}:`);
      console.log("Chunk index:", item.chunk_index);
      console.log("Similarity:", item.similarity);
      console.log("Gemini document match:",
        item.document_id === document.document_id);
    });

    if (results.length === 0) {
      throw new Error("Gemini search returned no matching chunks.");
    }

    console.log("\nSUCCESS: Gemini vector retrieval is working.");

  } catch (error) {
    console.error("\nGEMINI SEARCH TEST FAILED:");
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

testGeminiSearch();
