/**
 * Splits cleaned document text into overlapping chunks for embedding.
 * Uses a simple word-based approximation of tokens (~0.75 words/token
 * on average for English, so we slightly overshoot the word count to
 * approximate the configured token size). Good enough for RAG chunking
 * without pulling in a full tokenizer.
 */
function chunkText(text, {
  chunkSizeTokens = Number(process.env.CHUNK_SIZE_TOKENS) || 500,
  overlapTokens = Number(process.env.CHUNK_OVERLAP_TOKENS) || 80,
} = {}) {
  const wordsPerChunk = Math.floor(chunkSizeTokens * 0.75);
  const overlapWords = Math.floor(overlapTokens * 0.75);

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const chunks = [];
  let start = 0;
  let index = 0;

  while (start < words.length) {
    const end = Math.min(start + wordsPerChunk, words.length);
    const chunkWords = words.slice(start, end);
    chunks.push({
      text: chunkWords.join(' '),
      index,
      tokenCount: Math.round(chunkWords.length / 0.75),
    });
    index += 1;

    if (end === words.length) break;
    start = end - overlapWords;
    if (start < 0) start = 0;
  }

  return chunks;
}

module.exports = { chunkText };

/**
 * Guess the section heading a chunk belongs to: the most recent short,
 * heading-looking line (numbered, ALL CAPS, or Title-like without a final
 * period) seen at or before the start of the chunk.
 */
function looksLikeHeading(line) {
  const t = line.trim();
  if (t.length < 3 || t.length > 80) return false;
  if (/[.;,]$/.test(t)) return false;
  if (/^(\d+(\.\d+)*[.)]?|[IVX]+\.)\s+\S/.test(t)) return true;
  if (t === t.toUpperCase() && /[A-Z]/.test(t)) return true;
  const words = t.split(/\s+/);
  return words.length <= 8 && words.every((w) => /^[A-Z0-9(]/.test(w) || w.length <= 3);
}

/**
 * Chunk page-aware text. Each chunk keeps its page number and the nearest
 * preceding section heading. Chunk indexes run across the whole document.
 */
function chunkPages(pages, options = {}) {
  const out = [];
  let index = 0;
  let currentSection = null;

  for (const { page, text } of pages) {
    for (const line of text.split('\n')) {
      // headings found anywhere on the page update the running section
      if (looksLikeHeading(line)) currentSection = line.trim();
    }
    const pageChunks = chunkText(text.replace(/\n/g, ' \n '), options);
    for (const c of pageChunks) {
      out.push({
        text: c.text.replace(/ ?\n ?/g, '\n').trim(),
        index: index++,
        tokenCount: c.tokenCount,
        pageNumber: page,
        section: currentSection,
      });
    }
  }
  return out;
}

module.exports.chunkPages = chunkPages;
