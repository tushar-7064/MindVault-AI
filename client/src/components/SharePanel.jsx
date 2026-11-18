import { useCallback, useEffect, useState } from 'react';
import { listShares, shareDocument, revokeShare, errorMessage } from '../services/featureService';
import ErrorBanner from './ErrorBanner';

/** Owner-only: share a document (view only) with another MindVault user and revoke access. */
export default function SharePanel({ documentId }) {
  const [shares, setShares] = useState([]);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => listShares(documentId).then(setShares).catch((e) => setError(errorMessage(e))), [documentId]);
  useEffect(() => { load(); }, [load]);

  async function handleShare(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError('');
    try {
      await shareDocument(documentId, email.trim());
      setEmail('');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(id) {
    if (!window.confirm('Revoke access? They will no longer be able to open this document.')) return;
    try {
      await revokeShare(documentId, id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="panel">
      <h2>Sharing</h2>
      <p className="text-muted">Documents are private. Share with a specific MindVault user for view-only access, and revoke any time.</p>
      <ErrorBanner message={error} />
      <form className="fx-inline-form" onSubmit={handleShare}>
        <input type="email" placeholder="Their account email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn btn--primary" disabled={busy || !email.trim()}>Share</button>
      </form>
      <div className="fx-list">
        {shares.length === 0 && <p className="text-muted">Not shared with anyone.</p>}
        {shares.map((s) => (
          <div key={s.id} className="fx-list__row">
            <div><strong>{s.name || s.email}</strong><div className="text-muted fx-small">{s.email} · view only · since {new Date(s.created_at).toLocaleDateString()}</div></div>
            <button className="btn btn--danger" onClick={() => handleRevoke(s.id)}>Revoke</button>
          </div>
        ))}
      </div>
    </div>
  );
}
