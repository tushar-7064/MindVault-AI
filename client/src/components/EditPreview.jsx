import { useEffect, useState } from 'react';
import { getEditProposal, applyEdit, cancelEdit, restoreVersion, errorMessage } from '../services/featureService';
import { InlineDiff } from './DiffView';

/**
 * Chat card for an AI edit suggestion: Preview -> Apply / Cancel -> Undo.
 * The document is only changed when the user presses "Apply changes".
 */
export default function EditPreview({ documentId, proposalId }) {
  const [state, setState] = useState({ loading: true });
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState(''); // '', 'applied', 'cancelled', 'undone'
  const [resultVersion, setResultVersion] = useState(null);

  useEffect(() => {
    let alive = true;
    getEditProposal(documentId, proposalId)
      .then(({ proposal, currentVersion }) => {
        if (!alive) return;
        setState({ proposal, currentVersion });
        setSelected(proposal.changes.map((c) => c.index));
        if (proposal.status === 'applied') {
          setOutcome(currentVersion === proposal.result_version ? 'applied' : 'applied-old');
          setResultVersion(proposal.result_version);
        } else if (proposal.status === 'cancelled') setOutcome('cancelled');
      })
      .catch((err) => alive && setState({ error: errorMessage(err) }));
    return () => { alive = false; };
  }, [documentId, proposalId]);

  if (state.loading) return <div className="fx-edit fx-small text-muted">Loading suggested changes…</div>;
  if (state.error) return <div className="fx-edit fx-small">{state.error}</div>;

  const { proposal } = state;
  const toggle = (i) => setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));

  async function run(fn) {
    setBusy(true);
    setError('');
    try { await fn(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  const apply = () => run(async () => {
    const res = await applyEdit(documentId, proposalId, selected);
    setResultVersion(res.version.version_number);
    setOutcome('applied');
  });
  const cancel = () => run(async () => { await cancelEdit(documentId, proposalId); setOutcome('cancelled'); });
  const undo = () => run(async () => {
    const res = await restoreVersion(documentId, proposal.base_version);
    setResultVersion(res.version.version_number);
    setOutcome('undone');
  });

  return (
    <div className="fx-edit">
      <div className="fx-edit__title">Suggested changes · {proposal.changes.length} paragraph{proposal.changes.length > 1 ? 's' : ''}</div>

      {proposal.changes.map((c) => (
        <div key={c.index} className="fx-edit__change">
          {!outcome && (
            <label className="fx-check">
              <input type="checkbox" checked={selected.includes(c.index)} onChange={() => toggle(c.index)} />
              Paragraph {c.index + 1}{c.type === 'delete' ? ' (remove)' : ''}
            </label>
          )}
          {outcome && <div className="fx-small text-muted">Paragraph {c.index + 1}</div>}
          <div className="fx-edit__diff"><InlineDiff segments={c.diff} /></div>
        </div>
      ))}

      {error && <div className="fx-edit__error">{error}</div>}

      {!outcome && (
        <div className="fx-actions">
          <button className="btn btn--primary" disabled={busy || selected.length === 0} onClick={apply}>
            {busy ? 'Applying…' : `Apply changes (${selected.length})`}
          </button>
          <button className="btn btn--secondary" disabled={busy} onClick={cancel}>Cancel</button>
        </div>
      )}
      {outcome === 'applied' && (
        <div className="fx-actions">
          <span className="badge badge--green">Applied — version {resultVersion} created</span>
          <button className="btn btn--secondary" disabled={busy} onClick={undo}>Undo</button>
        </div>
      )}
      {outcome === 'applied-old' && <span className="badge badge--gray">Applied earlier — see version history on the document page</span>}
      {outcome === 'undone' && <span className="badge badge--gray">Undone — previous text restored as version {resultVersion}</span>}
      {outcome === 'cancelled' && <span className="badge badge--gray">Cancelled — document unchanged</span>}
    </div>
  );
}
