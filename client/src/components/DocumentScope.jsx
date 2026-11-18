import { useEffect, useRef, useState } from 'react';
import { listDocuments } from '../services/documentService';

/**
 * Lets the user choose which documents the AI should answer from.
 * Nothing selected = search all of the user's ready documents.
 */
export default function DocumentScope({ selectedIds, onChange, disabled, children }) {
  const [open, setOpen] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open || loaded) return;
    listDocuments(1, 100)
      .then((data) => {
        setDocuments((data.documents || []).filter((d) => d.status === 'ready'));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [open, loaded]);

  useEffect(() => {
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  function toggle(id) {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((x) => x !== id)
        : [...selectedIds, id]
    );
  }

  const label =
    selectedIds.length === 0
      ? 'All documents'
      : `${selectedIds.length} document${selectedIds.length > 1 ? 's' : ''} selected`;

  return (
    <div className="doc-scope" ref={ref}>
      <button
        type="button"
        className="doc-scope__toggle"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
      >
        <span>📄</span>
        <span>{label}</span>
        <span className="doc-scope__caret">▾</span>
      </button>

      {children}

      {open && (
        <div className="doc-scope__panel">
          {!loaded && <div className="doc-scope__empty">Loading documents…</div>}
          {loaded && documents.length === 0 && (
            <div className="doc-scope__empty">No processed documents yet.</div>
          )}
          {documents.map((doc) => (
            <label key={doc.id} className="doc-scope__item">
              <input
                type="checkbox"
                checked={selectedIds.includes(doc.id)}
                onChange={() => toggle(doc.id)}
              />
              <span className="truncate">{doc.file_name}</span>
            </label>
          ))}
          {selectedIds.length > 0 && (
            <button type="button" className="doc-scope__clear" onClick={() => onChange([])}>
              Clear selection (search all)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
