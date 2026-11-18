const { asyncHandler, ApiError } = require('../middleware/errorHandler');
const conversationModel = require('../models/conversationModel');
const {
  searchUserDocuments,
  countReadyDocuments,
  filterOwnedDocumentIds,
} = require('../services/vectorSearchService');
const {
  generateRagAnswer,
  ollamaChatStream,
  buildRagMessages,
  rewriteFollowUp,
  synthesizeRagAnswerFromExcerpts,
  NOT_FOUND_MESSAGE,
} = require('../services/aiService');
const { logUsage } = require('../models/usageModel');
const { assertCanUseAI } = require('../services/limitService');
const { isEditRequest } = require('../services/documentEditService');
const { createEditProposal } = require('./documentController');
const documentModel = require('../models/documentModel');
const { query } = require('../config/db');
const { notify } = require('../models/notificationModel');

const NO_DOCUMENTS_MESSAGE =
  "You don't have any processed documents yet. Upload a document and wait until it is ready, then ask again.";
const GREETINGS_RE =
  /^\s*(?:hi|hello|hey|heyy+|hola|namaste|greetings|good\s+(?:morning|afternoon|evening)|who\s+are\s+you|what\s+can\s+you\s+do|help|start)\b/i;
const GREETING_RESPONSE =
  "Hello! 👋 How can I help you today? You can ask me any question about your uploaded documents, ask for summaries, compare documents, or tell me to edit them.";

const DOC_QUERY_RE =
  /\b(?:how\s+many\s+(?:documents?|files?|pdfs?)|what\s+documents?|list\s+(?:my|all)?\s*documents?|show\s+(?:my|all)?\s*documents?|total\s+(?:number\s+of\s+)?documents?|which\s+documents?\s+(?:are|do\s+i\s+have))\b/i;

async function handleDocumentCountQuery(userId) {
  try {
    const { rows } = await query(
      `SELECT file_name, file_type, status, file_size 
         FROM documents 
        WHERE user_id = $1 
        ORDER BY created_at DESC`,
      [userId]
    );

    const readyDocs = rows.filter((d) => d.status === 'ready');
    const count = readyDocs.length;

    if (count === 0) {
      if (rows.length > 0) {
        return `You have ${rows.length} document${rows.length > 1 ? 's' : ''} uploaded, but processing is still in progress. Please wait a moment until they are ready.`;
      }
      return "You do not have any documents uploaded yet. You can upload documents via the **My Documents** section or click **+ Quick Upload** on your Dashboard.";
    }

    const docList = readyDocs
      .slice(0, 15)
      .map((d, idx) => `${idx + 1}. **${d.file_name}** (${(d.file_type || 'file').toUpperCase()})`)
      .join('\n');

    const more = readyDocs.length > 15 ? `\n...and ${readyDocs.length - 15} more.` : '';

    return `You currently have **${count} document${count > 1 ? 's' : ''}** uploaded and ready in your MindVault workspace:\n\n${docList}${more}\n\nYou can ask me questions about any of them, request summaries, or compare them!`;
  } catch (err) {
    console.error('Document count query error:', err);
    return "You have documents uploaded in your workspace. You can ask me questions about their contents anytime!";
  }
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUESTION_CHARS = 4000;

function parseDocumentIds(value) {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new ApiError(400, 'documentIds must be an array');
  if (value.length > 20) throw new ApiError(400, 'You can select up to 20 documents');
  if (!value.every((v) => typeof v === 'string' && UUID_RE.test(v))) {
    throw new ApiError(400, 'documentIds contains an invalid id');
  }
  return value;
}

function buildSources(chunks) {
  return chunks.map((c, i) => ({
    n: i + 1,
    documentId: c.document_id,
    fileName: c.file_name,
    chunkIndex: c.chunk_index,
    page: c.page_number || null,
    section: c.section || null,
    similarity: Number(c.similarity.toFixed(4)),
    snippet: String(c.chunk_text || '').slice(0, 400),
  }));
}

/**
 * Shared by the normal and streaming endpoints:
 * validates input, resolves the conversation and selected documents, loads
 * history, and retrieves relevant chunks.
 */
async function prepareChat(req) {
  await assertCanUseAI(req.user.id);

  const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
  if (!question) throw new ApiError(400, 'question is required');
  if (question.length > MAX_QUESTION_CHARS) {
    throw new ApiError(400, `question must be at most ${MAX_QUESTION_CHARS} characters`);
  }

  const requestedIds = parseDocumentIds(req.body.documentIds);
  const { conversationId } = req.body;
  if (conversationId !== undefined && conversationId !== null && !UUID_RE.test(String(conversationId))) {
    throw new ApiError(400, 'Invalid conversationId');
  }

  let conversation;
  let history = [];

  if (conversationId) {
    conversation = await conversationModel.getConversation(conversationId, req.user.id);
    if (!conversation) throw new ApiError(404, 'Conversation not found');
    history = await conversationModel.getRecentMessages(conversation.id, 12);
  }

  // Selected documents: explicit request > saved on the conversation > all documents.
  let documentIds;
  if (requestedIds !== undefined) {
    documentIds = await filterOwnedDocumentIds(req.user.id, requestedIds);
    if (requestedIds.length > 0 && documentIds.length === 0) {
      throw new ApiError(404, 'Selected documents were not found');
    }
  } else {
    documentIds = conversation?.document_ids || [];
  }

  if (!conversation) {
    const title = question.length > 60 ? `${question.slice(0, 60)}...` : question;
    conversation = await conversationModel.createConversation(req.user.id, title, documentIds);
  } else if (requestedIds !== undefined) {
    await conversationModel.setConversationDocuments(conversation.id, req.user.id, documentIds);
  }

  const readyCount = await countReadyDocuments(req.user.id, documentIds);

  // "Make the introduction more professional" etc. is an edit request, not a question.
  const editIntent = isEditRequest(question);
  const isGreeting = GREETINGS_RE.test(question);
  const isDocCountQuery = DOC_QUERY_RE.test(question);

  let chunks = [];
  if (readyCount > 0 && !editIntent && !isGreeting && !isDocCountQuery) {
    // Make follow-ups ("what are the three main points?") searchable.
    const searchQuery = await rewriteFollowUp(question, history);
    chunks = await searchUserDocuments({
      userId: req.user.id,
      questionText: searchQuery,
      documentIds,
    });
  }

  return { question, conversation, history, documentIds, readyCount, chunks, editIntent, isGreeting, isDocCountQuery };
}

// POST /api/chat  { question, conversationId?, documentIds? }   (non-streaming)
const chat = asyncHandler(async (req, res) => {
  const { question, conversation, history, readyCount, chunks, isGreeting, isDocCountQuery } = await prepareChat(req);

  await conversationModel.addMessage({ conversationId: conversation.id, role: 'user', content: question });

  let answer;
  let tokensUsed = 0;
  const notFoundPrecheck = chunks.length > 0 && synthesizeRagAnswerFromExcerpts(question, '', chunks) === NOT_FOUND_MESSAGE;
  if (isGreeting) {
    answer = GREETING_RESPONSE;
  } else if (isDocCountQuery) {
    answer = await handleDocumentCountQuery(req.user.id);
  } else if (readyCount === 0) {
    answer = NO_DOCUMENTS_MESSAGE;
  } else if (chunks.length === 0 || notFoundPrecheck) {
    answer = NOT_FOUND_MESSAGE;
  } else {
    ({ answer, tokensUsed } = await generateRagAnswer({ question, chunks, history }));
  }

  const isGreetingOrNotFound =
    isGreeting ||
    isDocCountQuery ||
    answer === NOT_FOUND_MESSAGE ||
    answer === GREETING_RESPONSE ||
    readyCount === 0;
  const sources = isGreetingOrNotFound ? [] : buildSources(chunks);
  const aiMessage = await conversationModel.addMessage({
    conversationId: conversation.id,
    role: 'assistant',
    content: answer,
    sources,
  });

  await conversationModel.touchConversation(conversation.id);
  await logUsage({ userId: req.user.id, requestType: 'chat', tokensUsed });

  res.json({
    success: true,
    data: { conversationId: conversation.id, message: aiMessage, sources },
    message: 'Success',
  });
});

const EDIT_SELECT_MESSAGE =
  'To edit a document, select exactly one document with the document selector above the chat, then send your request again.';

/** Picks the single document an edit request applies to, or null. */
async function resolveEditTarget(userId, documentIds) {
  if (documentIds.length === 1) return documentModel.getDocumentById(documentIds[0], userId);
  if (documentIds.length === 0) {
    const { rows } = await query(
      `SELECT id FROM documents WHERE user_id = $1 AND status = 'ready' LIMIT 2`,
      [userId]
    );
    if (rows.length === 1) return documentModel.getDocumentById(rows[0].id, userId);
  }
  return null;
}

function sse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  if (typeof res.flush === 'function') res.flush();
}

// POST /api/chat/stream  — same input as /chat, answer streamed as Server-Sent Events:
//   meta  { conversationId, sources }   sent first, once retrieval is done
//   token { text }                      repeated while the answer is generated
//   done  { message }                   final saved message
//   error { message }                   something went wrong
// The client can stop generation by aborting the request; the partial answer is saved.
const chatStream = asyncHandler(async (req, res) => {
  const { question, conversation, history, documentIds, readyCount, chunks, editIntent, isGreeting, isDocCountQuery } = await prepareChat(req);

  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const abort = new AbortController();
  let clientGone = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientGone = true;
      abort.abort();
    }
  });

  await conversationModel.addMessage({ conversationId: conversation.id, role: 'user', content: question });

  if (editIntent) {
    sse(res, 'meta', { conversationId: conversation.id, sources: [] });
    try {
      const target = await resolveEditTarget(req.user.id, documentIds);
      if (!target || target.status !== 'ready') {
        const content = target ? 'That document is still being processed. Try again once it is ready.' : EDIT_SELECT_MESSAGE;
        const message = await conversationModel.addMessage({ conversationId: conversation.id, role: 'assistant', content });
        sse(res, 'token', { text: content });
        sse(res, 'done', { message });
      } else {
        sse(res, 'status', { text: `Reading ${target.file_name}...` });
        const proposal = await createEditProposal({
          document: target,
          userId: req.user.id,
          instruction: question,
          signal: abort.signal,
          onProgress: ({ current, total }) => sse(res, 'status', { text: `Editing paragraph ${current} of ${total}...` }),
        });
        const count = proposal.changes.length;
        const content =
          count > 0
            ? `I suggest ${count} change${count > 1 ? 's' : ''} to **${target.file_name}**. Review the preview below, then apply or cancel. Nothing changes until you apply it.${proposal.note ? `\n\n${proposal.note}` : ''}`
            : proposal.note || 'I did not find anything to change.';
        const message = await conversationModel.addMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content,
          metadata: count > 0 ? { type: 'edit_proposal', proposalId: proposal.id, documentId: target.id, fileName: target.file_name } : {},
        });
        await conversationModel.touchConversation(conversation.id);
        if (count > 0) {
          sse(res, 'edit_preview', {
            proposal: {
              id: proposal.id,
              documentId: target.id,
              fileName: target.file_name,
              instruction: proposal.instruction,
              baseVersion: proposal.base_version,
              status: proposal.status,
              note: proposal.note,
              changes: proposal.changes,
            },
          });
        }
        sse(res, 'token', { text: content });
        sse(res, 'done', { message });
      }
    } catch (err) {
      if (!err.aborted && !clientGone) {
        console.error('Edit request failed:', err.message);
        notify(req.user.id, { type: 'ai_failed', title: 'AI request failed', message: 'The document edit could not be generated.' });
        sse(res, 'error', { message: err.statusCode && err.statusCode < 500 ? err.message : 'The AI model could not prepare the edit. Please try again.' });
      }
    }
    if (!clientGone) res.end();
    return;
  }

  const notFoundPrecheck = chunks.length > 0 && synthesizeRagAnswerFromExcerpts(question, '', chunks) === NOT_FOUND_MESSAGE;
  const noAnswerFromDocs = isGreeting || isDocCountQuery || readyCount === 0 || chunks.length === 0 || notFoundPrecheck;
  const sources = isGreeting || isDocCountQuery || noAnswerFromDocs ? [] : buildSources(chunks);
  sse(res, 'meta', { conversationId: conversation.id, sources });

  let answer = '';
  let tokensUsed = 0;
  let failure = null;

  try {
    if (noAnswerFromDocs) {
      if (isGreeting) {
        answer = GREETING_RESPONSE;
      } else if (isDocCountQuery) {
        answer = await handleDocumentCountQuery(req.user.id);
      } else if (readyCount === 0) {
        answer = NO_DOCUMENTS_MESSAGE;
      } else {
        answer = NOT_FOUND_MESSAGE;
      }
      sse(res, 'token', { text: answer });
    } else {
      const messages = buildRagMessages({ question, chunks, history });
      for await (const part of ollamaChatStream(messages, { signal: abort.signal, chunks })) {
        if (part.type === 'token') {
          answer += part.text;
          sse(res, 'token', { text: part.text });
        } else if (part.type === 'done') {
          tokensUsed = part.tokensUsed;
        }
      }
    }
  } catch (err) {
    if (!err.aborted && !clientGone) {
      console.error('Chat stream failed:', err.message);
      failure = err;
      notify(req.user.id, { type: 'ai_failed', title: 'AI request failed', message: 'The AI model could not finish a response.' });
    }
  }

  const finalAnswer = answer.trim();
  let aiMessage = null;
  if (finalAnswer) {
    const finalSources =
      isGreeting ||
        finalAnswer === NOT_FOUND_MESSAGE ||
        finalAnswer === GREETING_RESPONSE
        ? []
        : sources;
    aiMessage = await conversationModel.addMessage({
      conversationId: conversation.id,
      role: 'assistant',
      content: finalAnswer,
      sources: finalSources,
    });
    await conversationModel.touchConversation(conversation.id);
    await logUsage({ userId: req.user.id, requestType: 'chat', tokensUsed });
  }

  if (!clientGone) {
    if (failure && !finalAnswer) {
      sse(res, 'error', { message: 'The AI model could not generate a response. Please try again.' });
    } else {
      sse(res, 'done', { message: aiMessage, stopped: Boolean(failure) });
    }
    res.end();
  }
});

// GET /api/conversations
const listConversations = asyncHandler(async (req, res) => {
  const conversations = await conversationModel.listConversations(req.user.id);
  res.json({ success: true, data: { conversations }, message: 'Success' });
});

// GET /api/conversations/:id
const getConversation = asyncHandler(async (req, res) => {
  const conversation = await conversationModel.getConversation(req.params.id, req.user.id);
  if (!conversation) throw new ApiError(404, 'Conversation not found');
  res.json({ success: true, data: { conversation }, message: 'Success' });
});

// GET /api/conversations/:id/messages
const getMessages = asyncHandler(async (req, res) => {
  const conversation = await conversationModel.getConversation(req.params.id, req.user.id);
  if (!conversation) throw new ApiError(404, 'Conversation not found');
  const messages = await conversationModel.getMessages(req.params.id);
  res.json({ success: true, data: { messages }, message: 'Success' });
});

// GET /api/conversations/:id/export?format=txt|pdf
const exportConversation = asyncHandler(async (req, res) => {
  const format = String(req.query.format || 'txt').toLowerCase();
  if (!['txt', 'pdf'].includes(format)) throw new ApiError(400, 'format must be txt or pdf');
  const conversation = await conversationModel.getConversation(req.params.id, req.user.id);
  if (!conversation) throw new ApiError(404, 'Conversation not found');

  const exportService = require('../services/exportService');
  const data = await exportService.loadConversationForExport(conversation);
  const base = (conversation.title || 'conversation').replace(/[^\w.-]+/g, '_').slice(0, 60) || 'conversation';

  if (format === 'pdf') {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${base}.pdf"` });
    return res.send(exportService.toPdf(conversation, data));
  }
  res.set({ 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${base}.txt"` });
  res.send(exportService.toText(conversation, data));
});

// DELETE /api/conversations/:id
const deleteConversation = asyncHandler(async (req, res) => {
  const deleted = await conversationModel.deleteConversation(req.params.id, req.user.id);
  if (!deleted) throw new ApiError(404, 'Conversation not found');
  res.json({ success: true, data: {}, message: 'Conversation deleted' });
});

module.exports = {
  chat,
  chatStream,
  prepareChat,
  listConversations,
  getConversation,
  getMessages,
  deleteConversation,
  exportConversation,
};
