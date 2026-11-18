const { query } = require('../config/db');

async function createConversation(userId, title = 'New Conversation', documentIds = []) {
  const { rows } = await query(
    `INSERT INTO conversations (user_id, title, document_ids) VALUES ($1, $2, $3::uuid[]) RETURNING *`,
    [userId, title, documentIds]
  );
  return rows[0];
}

async function setConversationDocuments(id, userId, documentIds) {
  await query(
    `UPDATE conversations SET document_ids = $3::uuid[] WHERE id = $1 AND user_id = $2`,
    [id, userId, documentIds]
  );
}

// Most recent messages (oldest first) for LLM context.
async function getRecentMessages(conversationId, limit = 12) {
  const { rows } = await query(
    `SELECT role, content FROM (
       SELECT role, content, created_at FROM messages
       WHERE conversation_id = $1 ORDER BY created_at DESC LIMIT $2
     ) t ORDER BY created_at ASC`,
    [conversationId, limit]
  );
  return rows;
}

async function listConversations(userId) {
  const { rows } = await query(
    `SELECT c.*,
        (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message
     FROM conversations c
     WHERE c.user_id = $1
     ORDER BY c.updated_at DESC`,
    [userId]
  );
  return rows;
}

async function getConversation(id, userId) {
  const { rows } = await query(
    `SELECT * FROM conversations WHERE id = $1 AND user_id = $2`,
    [id, userId]
  );
  return rows[0] || null;
}

async function deleteConversation(id, userId) {
  const { rows } = await query(
    `DELETE FROM conversations WHERE id = $1 AND user_id = $2 RETURNING id`,
    [id, userId]
  );
  return rows[0] || null;
}

async function touchConversation(id) {
  await query(`UPDATE conversations SET updated_at = now() WHERE id = $1`, [id]);
}

async function addMessage({ conversationId, role, content, sources = [], metadata = {} }) {
  const { rows } = await query(
    `INSERT INTO messages (conversation_id, role, content, sources, metadata)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [conversationId, role, content, JSON.stringify(sources), JSON.stringify(metadata)]
  );
  return rows[0];
}

async function getMessages(conversationId) {
  const { rows } = await query(
    `SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC`,
    [conversationId]
  );
  return rows;
}

module.exports = {
  createConversation,
  setConversationDocuments,
  getRecentMessages,
  listConversations,
  getConversation,
  deleteConversation,
  touchConversation,
  addMessage,
  getMessages,
};
