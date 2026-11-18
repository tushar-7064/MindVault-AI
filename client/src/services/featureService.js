import api from './api';

const unwrap = (r) => r.data.data;
const LONG = { timeout: 300000 }; // local-model generations can take minutes

/* categories & tags */
export const getCategories = () => api.get('/documents/categories').then(unwrap).then((d) => d.categories);
export const listUserTags = () => api.get('/documents/tags').then(unwrap).then((d) => d.tags);
export const setCategory = (id, category) => api.put(`/documents/${id}/category`, { category }).then(unwrap);
export const addTag = (id, tag) => api.post(`/documents/${id}/tags`, { tag }).then(unwrap);
export const removeTag = (id, tag) => api.delete(`/documents/${id}/tags/${encodeURIComponent(tag)}`).then(unwrap);
export const reprocessDocument = (id) => api.post(`/documents/${id}/reprocess`).then(unwrap);

/* versions & AI edits */
export const listVersions = (id) => api.get(`/documents/${id}/versions`).then(unwrap);
export const getVersion = (id, n) => api.get(`/documents/${id}/versions/${n}`).then(unwrap).then((d) => d.version);
export const compareVersions = (id, from, to) => api.get(`/documents/${id}/versions/compare`, { params: { from, to } }).then(unwrap);
export const restoreVersion = (id, n) => api.post(`/documents/${id}/versions/${n}/restore`).then(unwrap);
export const previewEdit = (id, instruction) => api.post(`/documents/${id}/edit/preview`, { instruction }, LONG).then(unwrap);
export const getEditProposal = (id, proposalId) => api.get(`/documents/${id}/edits/${proposalId}`).then(unwrap);
export const applyEdit = (id, proposalId, acceptedIndexes) => api.post(`/documents/${id}/edits/${proposalId}/apply`, { acceptedIndexes }).then(unwrap);
export const cancelEdit = (id, proposalId) => api.post(`/documents/${id}/edits/${proposalId}/cancel`).then(unwrap);

/* study tools */
export const getCachedSummary = (documentId) => api.get('/study/summary', { params: { documentId } }).then(unwrap).then((d) => d.summary);
export const generateSummary = (documentId, refresh = false) => api.post('/study/summary', { documentId, refresh }, LONG).then(unwrap);
export const createQuiz = (payload) => api.post('/study/quizzes', payload, LONG).then(unwrap).then((d) => d.quiz);
export const listQuizzes = () => api.get('/study/quizzes').then(unwrap).then((d) => d.quizzes);
export const getQuiz = (id) => api.get(`/study/quizzes/${id}`).then(unwrap).then((d) => d.quiz);
export const submitQuiz = (id, answers) => api.post(`/study/quizzes/${id}/submit`, { answers }).then(unwrap);
export const deleteQuiz = (id) => api.delete(`/study/quizzes/${id}`).then(unwrap);
export const createFlashcards = (payload) => api.post('/study/flashcards', payload, LONG).then(unwrap).then((d) => d.set);
export const listFlashcards = () => api.get('/study/flashcards').then(unwrap).then((d) => d.sets);
export const getFlashcards = (id) => api.get(`/study/flashcards/${id}`).then(unwrap).then((d) => d.set);
export const deleteFlashcards = (id) => api.delete(`/study/flashcards/${id}`).then(unwrap);

/* sharing */
export const shareDocument = (id, email) => api.post(`/documents/${id}/shares`, { email }).then(unwrap).then((d) => d.share);
export const listShares = (id) => api.get(`/documents/${id}/shares`).then(unwrap).then((d) => d.shares);
export const revokeShare = (id, shareId) => api.delete(`/documents/${id}/shares/${shareId}`).then(unwrap);
export const listSharedWithMe = () => api.get('/shared').then(unwrap).then((d) => d.documents);
export const viewShared = (id) => api.get(`/shared/${id}`).then(unwrap);

/* notifications */
export const listNotifications = () => api.get('/notifications').then(unwrap);
export const markNotificationRead = (id) => api.post(`/notifications/${id}/read`).then(unwrap);
export const markAllNotificationsRead = () => api.post('/notifications/read-all').then(unwrap);

/* admin */
export const adminStats = () => api.get('/admin/stats').then(unwrap);
export const adminUsers = (search = '', page = 1) => api.get('/admin/users', { params: { search, page } }).then(unwrap);
export const adminUpdateLimits = (id, limits) => api.put(`/admin/users/${id}/limits`, limits).then(unwrap);

/* account (profile, usage, limits, role) - fetched once and shared */
let accountPromise = null;
export function getAccount(force = false) {
  if (!accountPromise || force) {
    accountPromise = api.get('/auth/me').then(unwrap).catch((err) => {
      accountPromise = null;
      throw err;
    });
  }
  return accountPromise;
}
export const resetAccountCache = () => { accountPromise = null; };

/* downloads (authenticated) */
export async function downloadFile(path, fallbackName, params) {
  const res = await api.get(path, { params, responseType: 'blob', timeout: 120000 });
  const disposition = res.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = match ? match[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const errorMessage = (err, fallback = 'Something went wrong. Please try again.') =>
  err?.response?.data?.message || (err?.code === 'ECONNABORTED' ? 'The request took too long. Please try again.' : err?.message) || fallback;
