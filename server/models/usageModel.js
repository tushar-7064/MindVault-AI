const { query } = require('../config/db');

async function logUsage({ userId, requestType, tokensUsed = 0 }) {
  await query(
    `INSERT INTO usage_logs (user_id, request_type, tokens_used) VALUES ($1, $2, $3)`,
    [userId, requestType, tokensUsed]
  );
}

async function getUsageSummary(userId) {
  const { rows } = await query(
    `SELECT request_type, COUNT(*)::int AS request_count, COALESCE(SUM(tokens_used),0)::int AS total_tokens
     FROM usage_logs
     WHERE user_id = $1
     GROUP BY request_type`,
    [userId]
  );
  return rows;
}

module.exports = { logUsage, getUsageSummary };
