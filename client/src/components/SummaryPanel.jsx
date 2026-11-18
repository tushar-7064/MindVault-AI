import { useEffect, useState } from 'react';
import { getCachedSummary, generateSummary, errorMessage } from '../services/featureService';
import ErrorBanner from './ErrorBanner';

export default function SummaryPanel({ documentId, version }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    getCachedSummary(documentId).then(setSummary).catch(() => {}).finally(() => setLoading(false));
  }, [documentId, version]);

  async function generate(refresh) {
    setGenerating(true);
    setError('');
    try {
      const res = await generateSummary(documentId, refresh);
      setSummary(res.summary);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="panel">
      <div className="fx-panel-head">
        <h2>AI summary</h2>
        {summary && <button className="btn btn--secondary" disabled={generating} onClick={() => generate(true)}>{generating ? 'Generating…' : 'Regenerate'}</button>}
      </div>
      <ErrorBanner message={error} />

      {!summary && !loading && (
        <>
          <p className="text-muted">Generate a short summary, key points, topics and conclusions from this document's actual text.</p>
          <button className="btn btn--primary" disabled={generating} onClick={() => generate(false)}>{generating ? 'Generating… this can take a minute' : 'Generate summary'}</button>
        </>
      )}

      {summary && (
        <div className="fx-summary">
          {summary.short && <><h3>Short summary</h3><p>{summary.short}</p></>}
          {summary.keyPoints?.length > 0 && <><h3>Key points</h3><ul>{summary.keyPoints.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
          {summary.topics?.length > 0 && <><h3>Important topics</h3><div className="fx-chips">{summary.topics.map((t, i) => <span key={i} className="fx-chip fx-chip--tag">{t}</span>)}</div></>}
          {summary.conclusions?.length > 0 && <><h3>Main conclusions</h3><ul>{summary.conclusions.map((p, i) => <li key={i}>{p}</li>)}</ul></>}
          {summary.sampled && <p className="text-muted fx-small">Long document: the summary is built from evenly sampled sections.</p>}
        </div>
      )}
    </div>
  );
}
