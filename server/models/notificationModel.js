const { query } = require('../config/db');

/** Create a notification. Never throws: a failed notification must not break the action. */
async function notify(userId, { type, title, message = null, link = null }) {
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, link) VALUES ($1, $2, $3, $4, $5)`,
      [userId, type, String(title).slice(0, 200), message, link]
    );
  } catch (err) {
    console.error('Failed to create notification:', err.message);
  }
}

async function listNotifications(userId, limit = 30) {
  const { rows } = await query(
    `SELECT id, type, title, message, link, is_read, created_at
       FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [userId, Math.min(Number(limit) || 30, 100)]
  );
  const { rows: c } = await query(
    `SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read`,
    [userId]
  );
  return { notifications: rows, unread: c[0].n };
}

async function markRead(userId, id) {
  await query(`UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2`, [id, userId]);
}

async function markAllRead(userId) {
  await query(`UPDATE notifications SET is_read = true WHERE user_id = $1 AND NOT is_read`, [userId]);
}

module.exports = { notify, listNotifications, markRead, markAllRead };
