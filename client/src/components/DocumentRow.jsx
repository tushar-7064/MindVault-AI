import { Link } from 'react-router-dom';
import StatusBadge from './StatusBadge';

function formatBytes(bytes) {
  if (!bytes) return '0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export default function DocumentRow({ document, onDelete }) {
  return (
    <div className="doc-row">
      <div className="doc-row__main">
        <span className="doc-row__icon">
          {document.file_type === 'pdf' ? '📕' : document.file_type === 'docx' ? '📘' : '📄'}
        </span>
        <div>
          <Link to={`/documents/${document.id}`} className="doc-row__name">{document.file_name}</Link>
          <div className="doc-row__meta">
            {document.file_type?.toUpperCase()} · {formatBytes(document.file_size)} ·{' '}
            {new Date(document.created_at).toLocaleDateString()} · {document.chunk_count || 0} chunks
          </div>
        </div>
      </div>
      <div className="doc-row__actions">
        <StatusBadge status={document.status} />
        <button className="btn btn--ghost btn--sm" onClick={() => onDelete(document.id)}>Delete</button>
      </div>
    </div>
  );
}
