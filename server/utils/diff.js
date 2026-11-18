/**
 * Text diff helpers (no external dependencies).
 *
 *  wordDiff(a, b)   -> [{ type: 'equal'|'add'|'del', text }]
 *  blockDiff(a, b)  -> point & paragraph-level diff with word-level detail for modified
 *                      paragraphs: [{ type: 'equal'|'added'|'removed'|'modified', a, b, similarity?, segments? }]
 */

function tokenize(text) {
  return String(text || '').match(/\s+|[^\s]+/g) || [];
}

function lcsOps(a, b, eq = (x, y) => x === y) {
  const n = a.length;
  const m = b.length;
  // dp[i][j] = LCS length of a[i..] and b[j..]
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) {
      ops.push(['equal', i, j]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push(['del', i, null]);
      i++;
    } else {
      ops.push(['add', null, j]);
      j++;
    }
  }
  while (i < n) ops.push(['del', i++, null]);
  while (j < m) ops.push(['add', null, j++]);
  return ops;
}

function wordDiff(a, b) {
  const ta = tokenize(a);
  const tb = tokenize(b);

  // Very large inputs: avoid an O(n*m) table, report one replacement.
  if (ta.length * tb.length > 4_000_000) {
    const out = [];
    if (a) out.push({ type: 'del', text: a });
    if (b) out.push({ type: 'add', text: b });
    return out;
  }

  const segments = [];
  const push = (type, text) => {
    const last = segments[segments.length - 1];
    if (last && last.type === type) last.text += text;
    else segments.push({ type, text });
  };

  for (const [op, i, j] of lcsOps(ta, tb)) {
    if (op === 'equal') push('equal', ta[i]);
    else if (op === 'del') push('del', ta[i]);
    else push('add', tb[j]);
  }
  return segments;
}

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * Intelligent section and paragraph splitter.
 * Handles single-newline PDF extracts, section headers (e.g. Summary, Skills,
 * Experience, Education, Projects), bullet points, and double-newline paragraphs.
 */
function splitParagraphs(text) {
  if (!text) return [];
  const clean = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return [];

  const SECTION_HEADINGS =
    /^(summary|professional summary|executive summary|career objective|objective|skills|technical skills|skills core technologies|core technologies|experience|work experience|professional experience|employment history|education|academic background|educational qualifications|projects|key projects|project work|certifications|courses & certifications|contact|contact information|profile|technical competencies)\b/i;

  const rawLines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const sections = [];
  let current = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const isHeading =
      SECTION_HEADINGS.test(line) ||
      (line.endsWith(':') && line.length < 50) ||
      /^#{1,6}\s+/.test(line);
    const isBullet = /^[-•*]|\d+\./.test(line);

    // If new heading or bullet begins and current accumulator has text, flush section
    if ((isHeading || isBullet) && current.length > 0) {
      sections.push(current.join(' '));
      current = [line];
    } else if (current.join(' ').length > 280 && (line.length < 50 || isHeading)) {
      sections.push(current.join(' '));
      current = [line];
    } else {
      current.push(line);
    }
  }

  if (current.length > 0) {
    sections.push(current.join(' '));
  }

  if (sections.length > 1) {
    return sections.map((p) => p.trim()).filter(Boolean);
  }

  // Fallback to double newline split
  return clean
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function tokenizeWords(str) {
  if (!str) return [];
  try {
    const m = String(str).toLowerCase().match(/[\p{L}\p{N}]+/gu);
    return m || [];
  } catch {
    return String(str).toLowerCase().match(/\S+/g) || [];
  }
}

/**
 * Computes semantic similarity (0.0 to 1.0) between two paragraphs
 * using word set Dice coefficient with section heading awareness.
 */
function paragraphSimilarity(strA, strB) {
  if (!strA || !strB) return 0;
  const nA = norm(strA);
  const nB = norm(strB);
  if (nA === nB) return 1.0;

  const wordsA = tokenizeWords(nA);
  const wordsB = tokenizeWords(nB);
  if (!wordsA.length || !wordsB.length) return 0;

  const setA = new Set(wordsA);
  const setB = new Set(wordsB);
  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }

  let dice = (2 * intersection) / (setA.size + setB.size);

  // Section keyword boost: if both paragraphs belong to similar sections (e.g. skills, education, summary)
  const SECTION_KEYWORDS = [
    'summary',
    'skills',
    'technologies',
    'experience',
    'education',
    'project',
    'projects',
    'certification',
    'certifications',
    'contact',
    'profile',
  ];
  const hasSharedHeading = SECTION_KEYWORDS.some((k) => setA.has(k) && setB.has(k));
  if (hasSharedHeading) {
    dice = Math.min(1.0, dice + 0.16);
  }

  return dice;
}

/**
 * Intelligent paragraph & point diff with similarity-based pairing.
 * Pairs corresponding sections/paragraphs (similarity >= 0.16) as 'modified',
 * while keeping unique items accurately as 'removed' or 'added'.
 */
function blockDiff(aText, bText) {
  const a = splitParagraphs(aText);
  const b = splitParagraphs(bText);

  let ops;
  if (a.length * b.length > 4_000_000) {
    // Too many paragraphs for an exact diff: pair them up by position.
    ops = [];
    const max = Math.max(a.length, b.length);
    for (let k = 0; k < max; k++) {
      if (k < a.length && k < b.length) {
        if (norm(a[k]) === norm(b[k])) {
          ops.push(['equal', k, k]);
        } else {
          ops.push(['del', k, null]);
          ops.push(['add', null, k]);
        }
      } else if (k < a.length) {
        ops.push(['del', k, null]);
      } else {
        ops.push(['add', null, k]);
      }
    }
  } else {
    ops = lcsOps(a, b, (x, y) => norm(x) === norm(y));
  }

  const out = [];
  let k = 0;
  while (k < ops.length) {
    const [op, i, j] = ops[k];
    if (op === 'equal') {
      out.push({ type: 'equal', a: a[i], b: b[j], similarity: 1.0 });
      k++;
      continue;
    }

    // Gather consecutive run of deletes and adds
    const dels = [];
    const adds = [];
    while (k < ops.length && ops[k][0] !== 'equal') {
      if (ops[k][0] === 'del') {
        dels.push({ text: a[ops[k][1]], origIndex: ops[k][1] });
      } else {
        adds.push({ text: b[ops[k][2]], origIndex: ops[k][2] });
      }
      k++;
    }

    // Match candidate deletes and adds by similarity
    const matchedDels = new Set();
    const matchedAdds = new Set();
    const candidates = [];

    for (let di = 0; di < dels.length; di++) {
      for (let aj = 0; aj < adds.length; aj++) {
        const sim = paragraphSimilarity(dels[di].text, adds[aj].text);
        if (sim >= 0.16) {
          candidates.push({ di, aj, sim });
        }
      }
    }

    // Best matches first (highest similarity)
    candidates.sort((x, y) => y.sim - x.sim);

    const pairs = [];
    for (const cand of candidates) {
      if (!matchedDels.has(cand.di) && !matchedAdds.has(cand.aj)) {
        matchedDels.add(cand.di);
        matchedAdds.add(cand.aj);
        pairs.push(cand);
      }
    }

    // Output matched pairs and unmatched items preserving document order
    let di = 0;
    let aj = 0;
    while (di < dels.length || aj < adds.length) {
      const pair = pairs.find((p) => p.di === di);
      if (pair) {
        const delItem = dels[pair.di];
        const addItem = adds[pair.aj];
        out.push({
          type: 'modified',
          a: delItem.text,
          b: addItem.text,
          similarity: Math.round(pair.sim * 100) / 100,
          segments: wordDiff(delItem.text, addItem.text),
        });
        di++;
        aj = Math.max(aj, pair.aj + 1);
      } else if (di < dels.length && !matchedDels.has(di)) {
        out.push({ type: 'removed', a: dels[di].text, b: null });
        di++;
      } else if (aj < adds.length && !matchedAdds.has(aj)) {
        out.push({ type: 'added', a: null, b: adds[aj].text });
        aj++;
      } else {
        if (di < dels.length) di++;
        if (aj < adds.length) aj++;
      }
    }

    // Catch any remaining unmatched adds
    for (let idx = 0; idx < adds.length; idx++) {
      if (!matchedAdds.has(idx) && !out.some((block) => block.b === adds[idx].text)) {
        out.push({ type: 'added', a: null, b: adds[idx].text });
      }
    }
  }

  return out;
}

function countWords(str) {
  if (!str) return 0;
  try {
    const m = String(str).match(/[\p{L}\p{N}]+/gu);
    return m ? m.length : 0;
  } catch {
    const m = String(str).match(/\S+/g);
    return m ? m.length : 0;
  }
}

function diffStats(blocks) {
  const stats = { added: 0, removed: 0, modified: 0, unchanged: 0 };
  for (const b of blocks || []) {
    if (b.type === 'equal') stats.unchanged++;
    else if (stats[b.type] !== undefined) stats[b.type]++;
  }
  return stats;
}

/**
 * Computes exact word-level statistics between Document A and Document B.
 * Uses multiset word frequency overlap to determine true matched words across
 * the full documents, ensuring that documents with shared vocabulary (like resumes)
 * accurately report matched words and match percentage.
 */
function diffWordStats(blocks = [], aText = '', bText = '') {
  // If full texts not supplied, extract from blocks
  const fullTextA =
    aText ||
    (blocks || [])
      .map((b) => b.a)
      .filter(Boolean)
      .join(' ');

  const fullTextB =
    bText ||
    (blocks || [])
      .map((b) => b.b)
      .filter(Boolean)
      .join(' ');

  const wordsA = tokenizeWords(fullTextA);
  const wordsB = tokenizeWords(fullTextB);

  const freqA = {};
  for (const w of wordsA) freqA[w] = (freqA[w] || 0) + 1;
  const freqB = {};
  for (const w of wordsB) freqB[w] = (freqB[w] || 0) + 1;

  let matchedWords = 0;
  for (const [w, countA] of Object.entries(freqA)) {
    if (freqB[w]) {
      matchedWords += Math.min(countA, freqB[w]);
    }
  }

  const totalWordsA = wordsA.length;
  const totalWordsB = wordsB.length;
  const addedWords = Math.max(0, totalWordsB - matchedWords);
  const removedWords = Math.max(0, totalWordsA - matchedWords);

  const totalWords = totalWordsA + totalWordsB;
  const percent =
    totalWords > 0
      ? Math.min(100, Math.max(0, Math.round(((2 * matchedWords) / totalWords) * 100)))
      : 100;

  return {
    matched: matchedWords,
    added: addedWords,
    removed: removedWords,
    totalA: totalWordsA,
    totalB: totalWordsB,
    percent,
  };
}

module.exports = {
  wordDiff,
  blockDiff,
  diffStats,
  diffWordStats,
  countWords,
  splitParagraphs,
  paragraphSimilarity,
};
