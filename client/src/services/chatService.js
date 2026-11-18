import api from './api';
import { auth } from '../firebase';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export const sendMessage = (question, conversationId, documentIds) =>
  api.post('/chat', { question, conversationId, documentIds }).then((r) => r.data.data);

/**
 * Streaming chat. Calls the server's Server-Sent-Events endpoint and reports
 * progress through callbacks:
 *   onMeta({ conversationId, sources })  – once retrieval has finished
 *   onToken(text)                        – for every piece of the answer
 *   onStatus(text)                       – progress while an edit is being prepared
 *   onDone({ message, stopped })         – final saved message
 * Pass an AbortSignal to stop generation. Rejects with an Error on failure.
 */
export async function streamMessage(
  { question, conversationId, documentIds },
  { onMeta, onToken, onDone, onStatus, signal } = {}
) {
  const token = await auth.currentUser?.getIdToken();

  const response = await fetch(`${API_BASE_URL}/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ question, conversationId, documentIds }),
    signal,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const body = await response.json();
      message = body.message || message;
    } catch {
      /* keep default message */
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatch = (block) => {
    let event = 'message';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length === 0) return;
    const data = JSON.parse(dataLines.join('\n'));

    if (event === 'meta') onMeta?.(data);
    else if (event === 'token') onToken?.(data.text);
    else if (event === 'status') onStatus?.(data.text);
    else if (event === 'done') onDone?.(data);
    else if (event === 'error') throw new Error(data.message || 'The AI request failed.');
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      dispatch(block);
    }
  }
}

export const listConversations = () =>
  api.get('/conversations').then((r) => r.data.data.conversations);

export const getConversation = (id) =>
  api.get(`/conversations/${id}`).then((r) => r.data.data.conversation);

export const getConversationMessages = (id) =>
  api.get(`/conversations/${id}/messages`).then((r) => r.data.data.messages);

export const deleteConversation = (id) => api.delete(`/conversations/${id}`).then((r) => r.data);

// params: { query, type, category, tags[], tagMode, dateFrom, dateTo, sort }
export const searchDocuments = (params) =>
  api
    .post('/search', typeof params === 'string' ? { query: params } : params)
    .then((r) => r.data.data.results);

export const runAiAction = (action, documentId) =>
  api.post(`/ai/${action}`, { documentId }).then((r) => r.data.data.result);
