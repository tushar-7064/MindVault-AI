const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const { query } = require('../config/db');
const documentModel = require('../models/documentModel');
const { generateDocumentAction } = require('../services/aiService');
const { logUsage } = require('../models/usageModel');
const { assertCanUseAI } = require('../services/limitService');

const PROMPTS = {
  summarize: 'Summarize the following document in a clear, concise way. Use short paragraphs or bullet points where helpful.',
  explain: 'Explain the following document in simple, easy-to-understand terms, as if teaching someone new to the topic.',
  quiz: 'Generate 5 multiple-choice quiz questions based on the following document. For each question, provide 4 options and clearly indicate the correct answer.',
  'interview-questions': 'Generate 8 interview questions (mix of conceptual and practical) that could be asked based on the following document, along with brief model answers.',
};

/** Reassembles a document's full text from its stored chunks, in order. */
async function getDocumentFullText(documentId, userId) {
  const document = await documentModel.getDocumentById(documentId, userId);
  if (!document) throw new ApiError(404, 'Document not found');
  if (document.status !== 'ready') throw new ApiError(400, `Document is not ready yet (status: ${document.status})`);

  const { rows } = await query(
    `SELECT chunk_text FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index ASC`,
    [documentId]
  );
  return rows.map((r) => r.chunk_text).join('\n\n');
}

function makeActionHandler(actionKey) {
  return asyncHandler(async (req, res) => {
    const { documentId } = req.body;
    if (!documentId) throw new ApiError(400, 'documentId is required');
    await assertCanUseAI(req.user.id);

    const documentText = await getDocumentFullText(documentId, req.user.id);
    const { result, tokensUsed } = await generateDocumentAction({
      actionPrompt: PROMPTS[actionKey],
      documentText,
    });

    await logUsage({ userId: req.user.id, requestType: actionKey, tokensUsed });

    res.json({ success: true, data: { result }, message: 'Success' });
  });
}

module.exports = {
  summarize: makeActionHandler('summarize'),
  explain: makeActionHandler('explain'),
  quiz: makeActionHandler('quiz'),
  interviewQuestions: makeActionHandler('interview-questions'),
};
