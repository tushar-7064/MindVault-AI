const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { query } = require('../config/db');
const documentModel = require('../models/documentModel');
const study = require('../services/studyService');
const versionService = require('../services/documentVersionService');
const { assertCanUseAI } = require('../services/limitService');
const { logUsage } = require('../models/usageModel');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIFFICULTIES = ['easy', 'medium', 'hard'];
const TYPES = ['mcq', 'tf', 'short'];

function requireUuid(v, name = 'id') {
  if (!UUID_RE.test(String(v))) throw new ApiError(400, `Invalid ${name}`);
}

async function loadDocumentText(documentId, userId) {
  requireUuid(documentId, 'documentId');
  const doc = await documentModel.getDocumentById(documentId, userId);
  if (!doc) throw new ApiError(404, 'Document not found');
  if (doc.status !== 'ready') throw new ApiError(409, 'This document is not ready yet.');
  const version = await versionService.ensureCurrentVersion(doc);
  return { doc, text: version.content_text, versionNumber: version.version_number };
}

/* ------------------------------- summary ------------------------------- */

// GET /api/study/summary?documentId=  -> cached summary for the current version, or null
const getCachedSummary = asyncHandler(async (req, res) => {
  requireUuid(req.query.documentId, 'documentId');
  const doc = await documentModel.getDocumentById(req.query.documentId, req.user.id);
  if (!doc) throw new ApiError(404, 'Document not found');
  const { rows } = await query(
    `SELECT content FROM document_summaries WHERE document_id = $1 AND version_number = $2`,
    [doc.id, doc.current_version || 1]
  );
  res.json({ success: true, data: { summary: rows[0]?.content || null }, message: 'Success' });
});

// POST /api/study/summary { documentId, refresh? }
const summary = asyncHandler(async (req, res) => {
  const { doc, text, versionNumber } = await loadDocumentText(req.body.documentId, req.user.id);

  if (!req.body.refresh) {
    const { rows } = await query(
      `SELECT content FROM document_summaries WHERE document_id = $1 AND version_number = $2`,
      [doc.id, versionNumber]
    );
    if (rows[0]) return res.json({ success: true, data: { summary: rows[0].content, cached: true }, message: 'Success' });
  }

  await assertCanUseAI(req.user.id);
  const { content, tokens } = await study.summarizeDocument(text);
  if (!content) throw new ApiError(502, 'The AI model could not produce a summary. Please try again.');

  await query(
    `INSERT INTO document_summaries (document_id, version_number, content) VALUES ($1, $2, $3)
     ON CONFLICT (document_id, version_number) DO UPDATE SET content = EXCLUDED.content, created_at = now()`,
    [doc.id, versionNumber, JSON.stringify(content)]
  );
  await logUsage({ userId: req.user.id, requestType: 'summary', tokensUsed: tokens });
  res.json({ success: true, data: { summary: content, cached: false }, message: 'Success' });
});

/* -------------------------------- quizzes -------------------------------- */

// POST /api/study/quizzes { documentId, count, difficulty, types[] }
const createQuiz = asyncHandler(async (req, res) => {
  const count = Math.min(Math.max(Number(req.body.count) || 5, 1), 15);
  const difficulty = DIFFICULTIES.includes(req.body.difficulty) ? req.body.difficulty : 'medium';
  const types = (Array.isArray(req.body.types) ? req.body.types : ['mcq']).filter((t) => TYPES.includes(t));
  if (types.length === 0) throw new ApiError(400, 'Choose at least one question type (mcq, tf, short).');

  const { doc, text } = await loadDocumentText(req.body.documentId, req.user.id);
  await assertCanUseAI(req.user.id);

  const { questions, tokens } = await study.generateQuestions({ text, count, difficulty, types: [...new Set(types)] });
  if (questions.length === 0) {
    throw new ApiError(502, 'The AI model could not produce valid questions from this document. Try again or choose fewer question types.');
  }

  const { rows } = await query(
    `INSERT INTO quizzes (user_id, document_id, title, difficulty, questions)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, title, difficulty, created_at`,
    [req.user.id, doc.id, `Quiz: ${doc.file_name}`.slice(0, 250), difficulty, JSON.stringify(questions)]
  );
  await logUsage({ userId: req.user.id, requestType: 'quiz_generate', tokensUsed: tokens });

  res.status(201).json({
    success: true,
    data: { quiz: { ...rows[0], questions: study.stripAnswers(questions), requested: count, generated: questions.length } },
    message: 'Quiz created',
  });
});

// GET /api/study/quizzes?documentId=
const listQuizzes = asyncHandler(async (req, res) => {
  const params = [req.user.id];
  let filter = '';
  if (req.query.documentId) {
    requireUuid(req.query.documentId, 'documentId');
    params.push(req.query.documentId);
    filter = 'AND q.document_id = $2';
  }
  const { rows } = await query(
    `SELECT q.id, q.title, q.difficulty, q.created_at, jsonb_array_length(q.questions) AS question_count,
            d.file_name,
            (SELECT MAX(a.score::float / NULLIF(a.total, 0)) FROM quiz_attempts a WHERE a.quiz_id = q.id) AS best_ratio
       FROM quizzes q JOIN documents d ON d.id = q.document_id
      WHERE q.user_id = $1 ${filter}
      ORDER BY q.created_at DESC LIMIT 50`,
    params
  );
  res.json({ success: true, data: { quizzes: rows }, message: 'Success' });
});

async function getOwnedQuiz(id, userId) {
  requireUuid(id);
  const { rows } = await query(`SELECT * FROM quizzes WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!rows[0]) throw new ApiError(404, 'Quiz not found');
  return rows[0];
}

// GET /api/study/quizzes/:id  (answers are NOT included)
const getQuiz = asyncHandler(async (req, res) => {
  const quiz = await getOwnedQuiz(req.params.id, req.user.id);
  res.json({
    success: true,
    data: { quiz: { id: quiz.id, title: quiz.title, difficulty: quiz.difficulty, created_at: quiz.created_at, questions: study.stripAnswers(quiz.questions) } },
    message: 'Success',
  });
});

// POST /api/study/quizzes/:id/submit { answers: [...] }
const submitQuiz = asyncHandler(async (req, res) => {
  const quiz = await getOwnedQuiz(req.params.id, req.user.id);
  if (!Array.isArray(req.body.answers)) throw new ApiError(400, 'answers must be an array');
  const result = study.gradeQuiz(quiz.questions, req.body.answers.slice(0, quiz.questions.length));
  await query(
    `INSERT INTO quiz_attempts (quiz_id, user_id, answers, score, total) VALUES ($1, $2, $3, $4, $5)`,
    [quiz.id, req.user.id, JSON.stringify(req.body.answers), result.score, result.total]
  );
  res.json({ success: true, data: result, message: 'Success' });
});

const deleteQuiz = asyncHandler(async (req, res) => {
  const quiz = await getOwnedQuiz(req.params.id, req.user.id);
  await query(`DELETE FROM quizzes WHERE id = $1`, [quiz.id]);
  res.json({ success: true, data: {}, message: 'Quiz deleted' });
});

/* ------------------------------- flashcards ------------------------------- */

// POST /api/study/flashcards { documentId, count, topic? }
const createFlashcards = asyncHandler(async (req, res) => {
  const count = Math.min(Math.max(Number(req.body.count) || 10, 1), 30);
  const topic = typeof req.body.topic === 'string' ? req.body.topic.trim().slice(0, 200) : '';
  const { doc, text } = await loadDocumentText(req.body.documentId, req.user.id);
  await assertCanUseAI(req.user.id);

  const { cards, tokens } = await study.generateFlashcards({ text, count, topic });
  if (cards.length === 0) throw new ApiError(502, 'The AI model could not produce flashcards from this document. Please try again.');

  const { rows } = await query(
    `INSERT INTO flashcard_sets (user_id, document_id, title, topic, cards)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, title, topic, created_at`,
    [req.user.id, doc.id, `Flashcards: ${doc.file_name}`.slice(0, 250), topic || null, JSON.stringify(cards)]
  );
  await logUsage({ userId: req.user.id, requestType: 'flashcards', tokensUsed: tokens });
  res.status(201).json({ success: true, data: { set: { ...rows[0], cards } }, message: 'Flashcards created' });
});

const listFlashcards = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT s.id, s.title, s.topic, s.created_at, jsonb_array_length(s.cards) AS card_count, d.file_name
       FROM flashcard_sets s JOIN documents d ON d.id = s.document_id
      WHERE s.user_id = $1 ORDER BY s.created_at DESC LIMIT 50`,
    [req.user.id]
  );
  res.json({ success: true, data: { sets: rows }, message: 'Success' });
});

async function getOwnedSet(id, userId) {
  requireUuid(id);
  const { rows } = await query(`SELECT * FROM flashcard_sets WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!rows[0]) throw new ApiError(404, 'Flashcard set not found');
  return rows[0];
}

const getFlashcards = asyncHandler(async (req, res) => {
  const set = await getOwnedSet(req.params.id, req.user.id);
  res.json({ success: true, data: { set }, message: 'Success' });
});

const deleteFlashcards = asyncHandler(async (req, res) => {
  const set = await getOwnedSet(req.params.id, req.user.id);
  await query(`DELETE FROM flashcard_sets WHERE id = $1`, [set.id]);
  res.json({ success: true, data: {}, message: 'Flashcard set deleted' });
});

module.exports = {
  getCachedSummary, summary, createQuiz, listQuizzes, getQuiz, submitQuiz, deleteQuiz,
  createFlashcards, listFlashcards, getFlashcards, deleteFlashcards,
};
