import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { listSharedWithMe, viewShared, errorMessage } from '../services/featureService';
import Loader from '../components/Loader';
import ErrorBanner from '../components/ErrorBanner';

export function SharedList() {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { listSharedWithMe().then(setDocs).catch((e) => setError(errorMessage(e))); }, []);

  if (!docs && !error) return <Loader label="Loading shared documents..." />;
  return (
    <div>
      <div className="page-header"><h1>Shared with me</h1></div>
      <ErrorBanner message={error} />
      <div className="panel">
        <p className="text-muted">Documents other MindVault users shared with you. Access is view-only and can be revoked by the owner.</p>
        {docs?.length === 0 && <p className="text-muted">Nothing has been shared with you yet.</p>}
        <div className="fx-list">
          {docs?.map((d) => (
            <div key={d.id} className="fx-list__row">
              <div>
                <Link to={`/shared/${d.id}`}><strong>{d.file_name}</strong></Link>
                <div className="text-muted fx-small">From {d.owner_name || d.owner_email} · {new Date(d.shared_at).toLocaleDateString()} · {d.file_type.toUpperCase()}</div>
              </div>
              <Link className="btn btn--secondary" to={`/shared/${d.id}`}>Open</Link>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SharedViewer() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { viewShared(id).then(setData).catch((e) => setError(errorMessage(e, 'This document is not available. Access may have been revoked.'))); }, [id]);

  if (!data && !error) return <Loader label="Opening document..." />;
  if (error) return <div><Link to="/shared">← Shared with me</Link><ErrorBanner message={error} /></div>;

  const { document: doc } = data;
  return (
    <div>
      <Link to="/shared">← Shared with me</Link>
      <div className="page-header"><h1>{doc.file_name}</h1></div>
      <div className="panel">
        <p className="text-muted">Shared by {doc.owner_name || doc.owner_email} · view only</p>
        {data.downloadUrl && <a className="btn btn--secondary" href={data.downloadUrl} target="_blank" rel="noreferrer">Download original</a>}
      </div>
      <div className="panel">
        <h2>Content</h2>
        {data.truncated && <p className="text-muted">Showing the first part of a long document.</p>}
        <pre className="fx-text">{data.text || 'No text available.'}</pre>
      </div>
    </div>
  );
}
