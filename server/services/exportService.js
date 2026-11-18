const { query } = require('../config/db');
const { createPdf } = require('../utils/simplePdf');

const fmt = (d) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

function sourceLine(s) {
  const loc = [s.page ? `Page ${s.page}` : null, s.section || null].filter(Boolean).join(', ');
  return `Source: ${s.fileName || 'Document'}${loc ? ` - ${loc}` : ''}`;
}

async function loadConversationForExport(conversation) {
  const { rows: messages } = await query(
    `SELECT role, content, sources, created_at FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC`,
    [conversation.id]
  );
  let documents = [];
  if (conversation.document_ids?.length) {
    const { rows } = await query(`SELECT file_name FROM documents WHERE id = ANY($1::uuid[]) AND user_id = $2`, [conversation.document_ids, conversation.user_id]);
    documents = rows.map((r) => r.file_name);
  }
  return { messages, documents };
}

function toText(conversation, { messages, documents }, exportedAt = new Date()) {
  const out = [`MindVault AI conversation: ${conversation.title || 'Conversation'}`, `Exported: ${fmt(exportedAt)}`];
  if (documents.length) out.push(`Documents: ${documents.join(', ')}`);
  out.push('', '='.repeat(60), '');
  for (const m of messages) {
    out.push(`[${fmt(m.created_at)}] ${m.role === 'user' ? 'You' : 'MindVault AI'}:`, m.content.trim());
    const sources = Array.isArray(m.sources) ? m.sources : [];
    for (const s of sources) out.push(sourceLine(s));
    out.push('');
  }
  return out.join('\n');
}

function toPdf(conversation, { messages, documents }, exportedAt = new Date()) {
  const lines = [
    { text: conversation.title || 'Conversation', bold: true, size: 16 },
    { text: `MindVault AI conversation - exported ${fmt(exportedAt)}`, size: 9 },
  ];
  if (documents.length) lines.push({ text: `Documents: ${documents.join(', ')}`, size: 9 });
  for (const m of messages) {
    lines.push({ text: `${m.role === 'user' ? 'You' : 'MindVault AI'}  -  ${fmt(m.created_at)}`, bold: true, size: 10, gap: 10 });
    lines.push({ text: m.content.trim(), size: 10 });
    for (const s of Array.isArray(m.sources) ? m.sources : []) lines.push({ text: sourceLine(s), size: 8.5 });
  }
  return createPdf(lines);
}

module.exports = { loadConversationForExport, toText, toPdf };
