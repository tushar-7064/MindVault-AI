import { useCallback, useEffect, useState } from 'react';
import { listVersions, getVersion, compareVersions, restoreVersion, downloadFile, errorMessage } from '../services/featureService';
import DiffView from './DiffView';
import ErrorBanner from './ErrorBanner';
import Loader from './Loader';

const SOURCE_LABEL = { original: 'Original', ai_edit: 'AI edit', restore: 'Restored' };

export default function VersionHistory({ documentId, refreshKey = 0, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState(null); // { type: 'text'|'diff', ... }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await listVersions(documentId));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [documentId]);

  useEffect(() => { load(); }, [load, refreshKey]);

  async function showText(n) {
    setError('');
    try {
      const v = await getVersion(documentId, n);
      setView({ type: 'text', version: n, text: v.content_text });
    } catch (err) { setError(errorMessage(err)); }
  }

  async function showDiff(from, to) {
    setError('');
    try {
      const d = await compareVersions(documentId, from, to);
      setView({ type: 'diff', from, to, ...d });
    } catch (err) { setError(errorMessage(err)); }
  }

  async function restore(n) {
    if (!window.confirm(`Restore version ${n}? This creates a new version with that text. Nothing is deleted.`)) return;
    setBusy(true);
    setError('');
    try {
      await restoreVersion(documentId, n);
      setView(null);
      await load();
      onChanged?.();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  if (!data) return error ? <ErrorBanner message={error} /> : <Loader label="Loading versions..." />;

  const current = data.currentVersion;

  return (
    <div className="panel">
      <h2>Version history</h2>
      <p className="text-muted">The original upload is always kept. Applying an AI edit or restoring creates a new version.</p>
      <ErrorBanner message={error} />

      <div className="fx-list">
        {data.versions.map((v) => (
          <div key={v.id} className="fx-list__row">
            <div>
              <strong>Version {v.version_number}</strong>{' '}
              {v.version_number === current && <span className="badge badge--green">Current</span>}{' '}
              <span className="badge badge--gray">{SOURCE_LABEL[v.source] || v.source}</span>
              <div className="text-muted fx-small">
                {new Date(v.created_at).toLocaleString()}
                {v.created_by_name ? ` · ${v.created_by_name}` : ''}
                {v.previous_version_number ? ` · based on v${v.previous_version_number}` : ''}
              </div>
              {v.change_summary && <div className="fx-small">{v.change_summary}</div>}
            </div>
            <div className="fx-actions">
              <button className="btn btn--secondary" onClick={() => showText(v.version_number)}>View</button>
              {v.version_number !== current && (
                <button className="btn btn--secondary" onClick={() => showDiff(v.version_number, current)}>Compare with current</button>
              )}
              <button className="btn btn--secondary" onClick={() => downloadFile(`/documents/${documentId}/versions/${v.version_number}/download`, `version-${v.version_number}.txt`).catch((e) => setError(errorMessage(e)))}>Download .txt</button>
              {v.version_number !== current && (
                <button className="btn btn--primary" disabled={busy} onClick={() => restore(v.version_number)}>Restore</button>
              )}
            </div>
          </div>
        ))}
      </div>

      {view?.type === 'text' && (
        <div className="fx-viewer">
          <div className="fx-viewer__head"><strong>Version {view.version}</strong><button className="btn btn--secondary" onClick={() => setView(null)}>Close</button></div>
          <pre className="fx-text">{view.text}</pre>
        </div>
      )}
      {view?.type === 'diff' && (
        <div className="fx-viewer">
          <div className="fx-viewer__head"><strong>Version {view.from} → Version {view.to}</strong><button className="btn btn--secondary" onClick={() => setView(null)}>Close</button></div>
          <DiffView blocks={view.blocks} stats={view.stats} leftLabel={`Version ${view.from}`} rightLabel={`Version ${view.to}`} />
        </div>
      )}
    </div>
  );
}
