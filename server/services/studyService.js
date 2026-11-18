/**
 * AI study tools generated from a document's real text:
 * summaries, quizzes (MCQ / true-false / short answer) and flashcards.
 */
const { ollamaChat } = require('./aiService');
const { splitParagraphs } = require('../utils/diff');

const STUDY_CHARS = Number(process.env.STUDY_CONTEXT_CHARS) || 6000;
const MAX_SEGMENTS = Number(process.env.STUDY_MAX_SEGMENTS) || 4;

/* ----------------------------- helpers ----------------------------- */

/** Evenly spaced paragraphs from the whole text, up to maxChars. */
function sampleText(text, maxChars = STUDY_CHARS) {
  if (text.length <= maxChars) return { text, sampled: false };
  const paras = splitParagraphs(text);
  const avg = Math.max(1, Math.floor(text.length / paras.length));
  const want = Math.max(1, Math.floor(maxChars / Math.min(avg, maxChars)));
  const step = Math.max(1, Math.floor(paras.length / want));
  const picked = [];
  let used = 0;
  for (let i = 0; i < paras.length && used < maxChars; i += step) {
    const p = paras[i].slice(0, Math.max(200, Math.floor(maxChars / want)));
    if (used + p.length > maxChars) break;
    picked.push(p);
    used += p.length + 2;
  }
  return { text: picked.join('\n\n'), sampled: true };
}

/** Tolerant JSON extraction from model output. Returns null when nothing parses. */
function parseJsonLoose(raw) {
  let t = String(raw || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '');
  const starts = [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0);
  if (!starts.length) return null;
  const start = Math.min(...starts);
  const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
  if (end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    try {
      return JSON.parse(t.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

async function askJson(system, user, { retries = 1, num_predict = 1200 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await ollamaChat(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: attempt === 0 ? 0.3 : 0.1, num_predict, num_ctx: 4096 }
    );
    const parsed = parseJsonLoose(res.message?.content);
    if (parsed) return { parsed, tokens: (res.eval_count || 0) + (res.prompt_eval_count || 0) };
  }
  return { parsed: null, tokens: 0 };
}

const STOP = new Set('the and for are was were with that this from have has had not but you your they their them what which when where who whom how why can will would could should about into than then there these those been being does did its also such only more most some any each other over under between'.split(' '));
const words = (s) => (String(s || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter((w) => !STOP.has(w));

/** True when enough significant words of the item appear in the source text. */
function groundedIn(sourceText, item) {
  const src = new Set(words(sourceText));
  const ws = words(item);
  if (ws.length === 0) return true;
  const hit = ws.filter((w) => src.has(w)).length;
  return hit / ws.length >= 0.4;
}

/* ----------------------------- summary ----------------------------- */

const SUMMARY_SYSTEM =
  'You summarise documents accurately. Use ONLY the supplied text. Never invent facts. Reply with JSON only.';

async function summarizeDocument(text) {
  const segCount = Math.min(MAX_SEGMENTS, Math.max(1, Math.ceil(text.length / STUDY_CHARS)));
  const size = Math.ceil(text.length / segCount);
  let tokens = 0;
  let sampled = false;
  const partials = [];

  for (let i = 0; i < segCount; i++) {
    const seg = sampleText(text.slice(i * size, (i + 1) * size), STUDY_CHARS);
    sampled = sampled || seg.sampled;
    if (segCount === 1) {
      partials.push(seg.text);
    } else {
      const r = await ollamaChat(
        [
          { role: 'system', content: 'Summarise the passage in 3-5 factual sentences using only the passage.' },
          { role: 'user', content: seg.text },
        ],
        { temperature: 0.2, num_predict: 260, num_ctx: 4096 }
      );
      tokens += (r.eval_count || 0) + (r.prompt_eval_count || 0);
      partials.push((r.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim());
    }
  }
  if (text.length > STUDY_CHARS * MAX_SEGMENTS) sampled = true;

  const { parsed, tokens: t2 } = await askJson(
    SUMMARY_SYSTEM,
    `${segCount > 1 ? 'Section summaries of one document' : 'Document text'}:\n\n${partials.join('\n\n')}\n\n` +
      'Return JSON exactly like: {"short":"2-4 sentence summary","keyPoints":["..."],"topics":["..."],"conclusions":["..."]}. ' +
      'keyPoints: 4-7 items. topics: 3-8 short phrases. conclusions: 1-4 items (empty array if the text states none).'
  );
  tokens += t2;
  if (!parsed || typeof parsed !== 'object') return { content: null, tokens };

  const list = (v) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, 10) : []);
  const content = {
    short: String(parsed.short || '').trim(),
    keyPoints: list(parsed.keyPoints),
    topics: list(parsed.topics),
    conclusions: list(parsed.conclusions),
    sampled,
  };
  if (!content.short && content.keyPoints.length === 0) return { content: null, tokens };
  return { content, tokens };
}

/* ------------------------------ quizzes ------------------------------ */

const TYPE_LABEL = { mcq: 'multiple-choice (exactly 4 options)', tf: 'true/false', short: 'short-answer' };

function distribute(count, types) {
  const out = {};
  types.forEach((t, i) => {
    out[t] = Math.floor(count / types.length) + (i < count % types.length ? 1 : 0);
  });
  return out;
}

/** Validate + normalise one model-produced question. Returns null if unusable. */
function normalizeQuestion(q) {
  if (!q || typeof q !== 'object') return null;
  const question = String(q.question || '').trim();
  const explanation = String(q.explanation || '').trim();
  if (question.length < 8) return null;
  const type = ['mcq', 'tf', 'short'].includes(q.type) ? q.type : null;

  if (type === 'mcq') {
    const options = Array.isArray(q.options) ? q.options.map((o) => String(o).trim()).filter(Boolean) : [];
    if (options.length !== 4 || new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;
    let idx = Number.isInteger(q.answerIndex) ? q.answerIndex : options.findIndex((o) => o.toLowerCase() === String(q.answer || '').trim().toLowerCase());
    if (!(idx >= 0 && idx < 4)) return null;
    return { type, question, options, answerIndex: idx, explanation };
  }
  if (type === 'tf') {
    const a = typeof q.answer === 'boolean' ? q.answer : /^true$/i.test(String(q.answer).trim()) ? true : /^false$/i.test(String(q.answer).trim()) ? false : null;
    if (a === null) return null;
    return { type, question, answer: a, explanation };
  }
  if (type === 'short') {
    const answer = String(q.answer || '').trim();
    if (answer.length < 2) return null;
    return { type, question, answer, explanation };
  }
  return null;
}

async function generateQuestions({ text, count, difficulty, types }) {
  const source = sampleText(text).text;
  const good = [];
  let tokens = 0;

  for (let round = 0; round < 2 && good.length < count; round++) {
    const remaining = count - good.length;
    const plan = distribute(remaining, types);
    const planText = Object.entries(plan).filter(([, n]) => n > 0).map(([t, n]) => `${n} ${TYPE_LABEL[t]}`).join(', ');
    const { parsed, tokens: t } = await askJson(
      'You write exam questions strictly from a supplied document. Every question and answer must be supported by the text. Reply with JSON only.',
      `DOCUMENT:\n${source}\n\nWrite ${planText} question(s) at ${difficulty} difficulty` +
        (good.length ? `, different from: ${good.map((g) => g.question).join(' | ').slice(0, 600)}` : '') +
        '.\nReturn JSON: {"questions":[{"type":"mcq|tf|short","question":"...","options":["A","B","C","D"],"answerIndex":0,"answer":"(true/false for tf, text for short)","explanation":"why, citing the document"}]}. ' +
        'Only mcq has options/answerIndex. Only tf/short have answer.',
      { num_predict: 1400 }
    );
    tokens += t;
    const arr = Array.isArray(parsed) ? parsed : parsed?.questions;
    for (const raw of arr || []) {
      const q = normalizeQuestion(raw);
      if (!q || !types.includes(q.type)) continue;
      const answerText = q.type === 'mcq' ? q.options[q.answerIndex] : q.type === 'short' ? q.answer : '';
      if (!groundedIn(text, `${q.question} ${answerText}`)) continue; // not from the document
      if (good.some((g) => g.question.toLowerCase() === q.question.toLowerCase())) continue;
      good.push(q);
      if (good.length >= count) break;
    }
  }
  return { questions: good.slice(0, count), tokens };
}

/** Removes answers so a quiz can be taken. */
function stripAnswers(questions) {
  return questions.map(({ type, question, options }) => ({ type, question, ...(options ? { options } : {}) }));
}

function shortAnswerCorrect(given, expected) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!norm(given)) return false;
  if (norm(given) === norm(expected)) return true;
  const keys = words(expected);
  if (keys.length === 0) return false;
  const g = new Set(words(given));
  return keys.filter((k) => g.has(k)).length / keys.length >= 0.6;
}

/** Grades answers: MCQ -> chosen option index, TF -> boolean, short -> text. */
function gradeQuiz(questions, answers) {
  const details = questions.map((q, i) => {
    const given = answers?.[i];
    let correct = false;
    if (q.type === 'mcq') correct = Number.isInteger(given) && given === q.answerIndex;
    else if (q.type === 'tf') correct = typeof given === 'boolean' && given === q.answer;
    else correct = shortAnswerCorrect(given, q.answer);
    return {
      question: q.question,
      type: q.type,
      options: q.options,
      given: given ?? null,
      correctAnswer: q.type === 'mcq' ? q.options[q.answerIndex] : q.answer,
      correctIndex: q.type === 'mcq' ? q.answerIndex : undefined,
      explanation: q.explanation,
      correct,
    };
  });
  return { score: details.filter((d) => d.correct).length, total: details.length, details };
}

/* ---------------------------- flashcards ---------------------------- */

async function generateFlashcards({ text, count, topic }) {
  const source = topic ? sampleText(text).text : sampleText(text).text;
  const { parsed, tokens } = await askJson(
    'You create study flashcards strictly from a supplied document. Use only facts in the text. Reply with JSON only.',
    `DOCUMENT:\n${source}\n\nCreate ${count} flashcards${topic ? ` about "${topic}"` : ''}. ` +
      'Return JSON: {"cards":[{"front":"question or term","back":"short answer or explanation"}]}.',
    { num_predict: 1200 }
  );
  const arr = Array.isArray(parsed) ? parsed : parsed?.cards;
  const cards = [];
  for (const c of arr || []) {
    const front = String(c?.front || c?.question || c?.term || '').trim();
    const back = String(c?.back || c?.answer || c?.definition || '').trim();
    if (front.length < 2 || back.length < 2) continue;
    if (!groundedIn(text, `${front} ${back}`)) continue;
    if (cards.some((x) => x.front.toLowerCase() === front.toLowerCase())) continue;
    cards.push({ front, back });
    if (cards.length >= count) break;
  }
  return { cards, tokens };
}

module.exports = {
  sampleText,
  parseJsonLoose,
  groundedIn,
  summarizeDocument,
  generateQuestions,
  normalizeQuestion,
  stripAnswers,
  gradeQuiz,
  shortAnswerCorrect,
  generateFlashcards,
};
