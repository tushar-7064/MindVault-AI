require('dotenv').config();
const { query } = require('../config/db');
const { generateEmbedding } = require('../services/aiService');

const STOP_WORDS = new Set([
  'tell', 'me', 'about', 'what', 'is', 'are', 'the', 'a', 'an', 'in', 'of',
  'for', 'to', 'how', 'do', 'can', 'you', 'explain', 'give', 'show', 'describe',
  'please', 'my', 'your', 'i', 'want', 'know', 'which', 'who', 'whom', 'why',
  'does', 'with', 'and', 'from', 'help'
]);

function extractSearchTerms(question) {
  return String(question || '')
    .toLowerCase()
    .replace(/[^a-z0-9_\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

async function testSearch(question) {
  const terms = extractSearchTerms(question);
  const cleanQ = terms.length > 0 ? terms.join(' ') : question;
  const qEmb = await generateEmbedding(cleanQ);

  const { rows } = await query(
    `SELECT
       chunk_index,
       page_number,
       section,
       (1 - (embedding <=> $1)) as sim,
       chunk_text
     FROM document_chunks
     WHERE document_id = $2
     ORDER BY sim DESC
     LIMIT 3`,
    ['[' + qEmb.join(',') + ']', '1582d5ad-edab-4d08-851d-d5399685299c']
  );

  console.log(`\nResults for: "${question}" (clean: "${cleanQ}"):`);
  rows.forEach((r, i) => {
    console.log(`  #${i+1}: Page ${r.page_number} (idx ${r.chunk_index}, sim: ${Number(r.sim).toFixed(4)}) -> ${r.chunk_text.slice(0, 90)}...`);
  });
}

async function run() {
  await testSearch('tell me about joins');
  await testSearch('data types in mysql');
  await testSearch('what is sql injection?');
}

run().catch(console.error).finally(() => process.exit());
