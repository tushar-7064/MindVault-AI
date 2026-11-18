/**
 * AI document editing: turns an instruction like "make the introduction more
 * professional" into a reviewable set of paragraph-level changes. Nothing is
 * written to the document here - changes only become a new version when the
 * user applies them (see documentVersionService).
 */
const { ollamaChat } = require('./aiService');
const { wordDiff, splitParagraphs } = require('../utils/diff');

const MAX_EDIT_BLOCKS = Number(process.env.MAX_EDIT_BLOCKS) || 20;
const MAX_BLOCK_CHARS = 1200;

/* ------------------------------------------------------------------ */
/* Intent detection                                                    */
/* ------------------------------------------------------------------ */

const EDIT_VERBS =
  'make|fix|rewrite|rephrase|reword|shorten|condense|improve|change|edit|remove|delete|convert|simplify|proofread|polish|expand|add|correct|replace|tighten|clean up|turn';

const EDIT_INTENT_RE = new RegExp(
  `^\\s*(?:(?:please|kindly)\\s+)?(?:(?:can|could|would) you(?: please)?\\s+|i (?:want|need|would like) you to\\s+|i'd like you to\\s+)?(?:${EDIT_VERBS})\\b`,
  'i'
);

/** True when the message reads as a request to change the document's text. */
function isEditRequest(question) {
  return EDIT_INTENT_RE.test(String(question || ''));
}

/* ------------------------------------------------------------------ */
/* Splitting the document into editable blocks                         */
/* ------------------------------------------------------------------ */

function splitLongBlock(block) {
  if (block.length <= MAX_BLOCK_CHARS) return [block];
  const lines = block.split('\n');
  const out = [];
  let cur = '';
  const flush = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  };
  for (const line of lines) {
    const pieces = line.length > MAX_BLOCK_CHARS ? line.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) || [line] : [line];
    for (const piece of pieces) {
      if (cur.length + piece.length + 1 > MAX_BLOCK_CHARS) flush();
      cur += (cur ? '\n' : '') + piece;
    }
  }
  flush();
  return out;
}

function splitBlocks(text) {
  return splitParagraphs(text).flatMap(splitLongBlock);
}

function joinBlocks(blocks) {
  return blocks.filter((b) => b !== null && b !== undefined && String(b).trim() !== '').join('\n\n');
}

function isHeading(block) {
  const t = block.trim();
  if (t.length < 2 || t.length > 80 || t.includes('\n')) return false;
  if (/[.;,:]$/.test(t)) return false;
  return t.split(/\s+/).length <= 9;
}

/* ------------------------------------------------------------------ */
/* Which blocks does the instruction talk about?                       */
/* ------------------------------------------------------------------ */

const ORDINALS = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, last: -1, final: -1 };

function sectionRange(blocks, headingRe) {
  const h = blocks.findIndex((b) => isHeading(b) && headingRe.test(b));
  if (h === -1) return null;
  let end = h + 1;
  while (end < blocks.length && !isHeading(blocks[end])) end++;
  const body = [];
  for (let i = h + 1; i < end; i++) body.push(i);
  return body.length ? body : null;
}

function resolveTargets(blocks, instruction) {
  const text = String(instruction || '');
  const all = blocks.map((_, i) => i);

  let m = text.match(/\bparagraph\s+(\d+)\b/i);
  if (m) {
    const idx = Number(m[1]) - 1;
    if (idx >= 0 && idx < blocks.length) return { indexes: [idx], label: `paragraph ${m[1]}` };
  }

  m = text.match(/\b(first|second|third|fourth|fifth|last|final)\s+paragraph\b/i);
  if (m) {
    const n = ORDINALS[m[1].toLowerCase()];
    const idx = n === -1 ? blocks.length - 1 : n - 1;
    if (idx >= 0 && idx < blocks.length) return { indexes: [idx], label: `${m[1].toLowerCase()} paragraph` };
  }

  if (/\b(introduction|intro|opening)\b/i.test(text)) {
    const range = sectionRange(blocks, /intro|overview|background|abstract/i);
    return { indexes: range || all.slice(0, Math.min(2, all.length)), label: 'introduction' };
  }

  if (/\b(conclusion|conclusions|closing|ending|final thoughts)\b/i.test(text)) {
    const range = sectionRange(blocks, /conclusion|summary|closing|final/i);
    return { indexes: range || all.slice(Math.max(0, all.length - 2)), label: 'conclusion' };
  }

  // Named section: `the "Methods" section`, `section called Methods`, `the Methods section`
  const quoted =
    text.match(/\bsection\s+(?:called|named|titled)?\s*["“']([^"”']{2,60})["”']/i) ||
    text.match(/\b(?:the\s+)?["“']([^"”']{2,60})["”']\s+section\b/i);
  const candidates = [];
  if (quoted) candidates.push(quoted[1].trim());
  const bare = text.match(/((?:[A-Za-z][A-Za-z0-9&-]*\s+){0,3}[A-Za-z][A-Za-z0-9&-]*)\s+section\b/i);
  if (bare) {
    const words = bare[1].trim().split(/\s+/);
    // try the longest phrase first, then shorter ones (drops verbs like "Shorten the")
    for (let k = 0; k < words.length; k++) candidates.push(words.slice(k).join(' '));
  }
  for (const name of candidates) {
    if (!name || /^(the|this|that|my|a|an)$/i.test(name)) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const range = sectionRange(blocks, new RegExp(escaped, 'i'));
    if (range) return { indexes: range, label: `"${name}" section` };
  }

  return { indexes: all, label: 'whole document' };
}

/* ------------------------------------------------------------------ */
/* Deterministic edit: remove repeated paragraphs                      */
/* ------------------------------------------------------------------ */

const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

function jaccard(a, b) {
  const sa = new Set(a.split(' '));
  const sb = new Set(b.split(' '));
  let inter = 0;
  sa.forEach((w) => sb.has(w) && inter++);
  const union = sa.size + sb.size - inter;
  return union === 0 ? 1 : inter / union;
}

function findDuplicateBlocks(blocks, indexes) {
  const seen = [];
  const dupes = [];
  for (const i of indexes) {
    const n = normalize(blocks[i]);
    if (n.split(' ').length < 4) continue;
    if (seen.some((s) => s === n || jaccard(s, n) >= 0.9)) dupes.push(i);
    else seen.push(n);
  }
  return dupes;
}

const REMOVE_REPETITION_RE = /\b(remove|delete|get rid of|eliminate|cut)\b.*\b(repetit\w*|duplicat\w*|redundan\w*|repeated)\b/i;

/* ------------------------------------------------------------------ */
/* LLM rewriting of one block                                          */
/* ------------------------------------------------------------------ */

function cleanModelOutput(text) {
  let t = String(text || '');
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, '');
  t = t.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '');
  t = t.trim();
  t = t.replace(/^(here(?:'s| is)[^\n]*:|sure[^\n]*:|revised (?:text|passage)[^\n]*:)\s*\n+/i, '');
  if (/^["“].*["”]$/s.test(t)) t = t.slice(1, -1);
  return t.trim();
}

async function rewriteBlock(block, instruction, { signal } = {}) {
  if (signal?.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
  const estTokens = Math.ceil(block.length / 3.5);

  const response = await ollamaChat(
    [
      {
        role: 'system',
        content:
          'You are a careful document editor. Apply the user\'s instruction to the passage. ' +
          'Keep the original meaning and facts, keep the same language, and do not add new facts unless the instruction asks you to add content. ' +
          'Output ONLY the edited passage - no quotes, no explanations, no preamble.',
      },
      { role: 'user', content: `Instruction: ${instruction}\n\nPassage:\n${block}` },
    ],
    {
      temperature: 0.2,
      num_predict: Math.min(1024, Math.max(128, Math.ceil(estTokens * 1.7) + 64)),
      num_ctx: 4096,
    }
  );

  return cleanModelOutput(response.message?.content);
}

/* ------------------------------------------------------------------ */
/* Proposal generation                                                 */
/* ------------------------------------------------------------------ */

/**
 * Returns { changes, note } where each change is
 *   { index, type: 'replace'|'delete', original, proposed, diff }
 * `rewrite` can be injected for testing.
 */
async function generateEditProposal({ text, instruction, onProgress, signal, rewrite = rewriteBlock }) {
  const blocks = splitBlocks(text);
  if (blocks.length === 0) throw new Error('This document has no text to edit.');

  const { indexes, label } = resolveTargets(blocks, instruction);
  const changes = [];
  let note = '';

  if (REMOVE_REPETITION_RE.test(instruction)) {
    for (const i of findDuplicateBlocks(blocks, indexes)) {
      changes.push({ index: i, type: 'delete', original: blocks[i], proposed: '', diff: [{ type: 'del', text: blocks[i] }] });
    }
    note = changes.length
      ? `Found ${changes.length} repeated paragraph${changes.length > 1 ? 's' : ''} in the ${label}.`
      : `No repeated paragraphs were found in the ${label}.`;
    return { changes, note, blockCount: blocks.length };
  }

  let targets = indexes;
  if (targets.length > MAX_EDIT_BLOCKS) {
    targets = targets.slice(0, MAX_EDIT_BLOCKS);
    note = `This document is long, so only the first ${MAX_EDIT_BLOCKS} paragraphs of the ${label} were edited. Ask again with a specific section to edit the rest.`;
  }

  for (let n = 0; n < targets.length; n++) {
    const i = targets[n];
    if (isHeading(blocks[i]) && targets.length > 1) continue; // leave headings alone in bulk edits
    onProgress?.({ current: n + 1, total: targets.length });

    let proposed;
    try {
      proposed = await rewrite(blocks[i], instruction, { signal });
    } catch (err) {
      if (err.aborted) throw err;
      throw new Error(`The AI model failed while editing paragraph ${i + 1}: ${err.message}`);
    }

    // Ignore empty, unchanged or runaway output.
    if (!proposed || proposed === blocks[i]) continue;
    if (proposed.length > blocks[i].length * 4 + 400) continue;

    changes.push({ index: i, type: 'replace', original: blocks[i], proposed, diff: wordDiff(blocks[i], proposed) });
  }

  if (changes.length === 0 && !note) note = `No changes were suggested for the ${label}.`;
  return { changes, note, label, blockCount: blocks.length };
}

/** Apply the accepted changes of a proposal to the base text. */
function applyChanges(text, changes, acceptedIndexes) {
  const blocks = splitBlocks(text);
  const accepted = acceptedIndexes ? new Set(acceptedIndexes) : null;
  let applied = 0;

  for (const c of changes) {
    if (accepted && !accepted.has(c.index)) continue;
    if (c.index < 0 || c.index >= blocks.length) continue;
    // Guard: only touch the block if it is still what the AI saw.
    if (blocks[c.index] !== c.original) continue;
    blocks[c.index] = c.type === 'delete' ? null : c.proposed;
    applied++;
  }
  return { text: joinBlocks(blocks), applied };
}

module.exports = {
  isEditRequest,
  splitBlocks,
  joinBlocks,
  resolveTargets,
  findDuplicateBlocks,
  generateEditProposal,
  applyChanges,
  cleanModelOutput,
};
