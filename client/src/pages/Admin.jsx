import { useCallback, useEffect, useState } from 'react';
import { adminStats, adminUsers, adminUpdateLimits, errorMessage } from '../services/featureService';
import Loader from '../components/Loader';
import ErrorBanner from '../components/ErrorBanner';

const mb = (b) => `${(b / 1048576).toFixed(b < 10485760 ? 2 : 0)} MB`;
const Stat = ({ value, label }) => (
  <div className="stat-card"><div><div className="stat-card__value">{value}</div><div className="stat-card__label">{label}</div></div></div>
);

function LimitsEditor({ user, onSaved, onCancel }) {
  const [v, setV] = useState({ max_documents: '', max_storage_mb: '', max_ai_requests_per_day: '' });
  const [error, setError] = useState('');
  async function save(e) {
    e.preventDefault();
    try { await adminUpdateLimits(user.id, v); onSaved(); } catch (err) { setError(errorMessage(err)); }
  }
  return (
    <form className="fx-form fx-limits" onSubmit={save}>
      <strong>Limits for {user.email}</strong>
      <p className="text-muted fx-small">Leave a field empty to use the default from the server settings.</p>
      <ErrorBanner message={error} />
      <label>Max documents<input type="number" min="0" value={v.max_documents} onChange={(e) => setV({ ...v, max_documents: e.target.value })} /></label>
      <label>Max storage (MB)<input type="number" min="0" value={v.max_storage_mb} onChange={(e) => setV({ ...v, max_storage_mb: e.target.value })} /></label>
      <label>AI requests per day<input type="number" min="0" value={v.max_ai_requests_per_day} onChange={(e) => setV({ ...v, max_ai_requests_per_day: e.target.value })} /></label>
      <div className="fx-actions"><button className="btn btn--primary">Save</button><button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function Admin() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState({ users: [], total: 0 });
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const loadUsers = useCallback((q) => adminUsers(q).then(setUsers).catch((e) => setError(errorMessage(e))), []);
  useEffect(() => {
    adminStats().then(setStats).catch((e) => setError(errorMessage(e, 'Admin access required.')));
    loadUsers('');
  }, [loadUsers]);

  if (!stats && !error) return <Loader label="Loading admin dashboard..." />;
  const t = stats?.totals;
  const sys = stats?.system;

  return (
    <div>
      <div className="page-header"><h1>Admin Dashboard</h1></div>
      <ErrorBanner message={error} />

      {t && (
        <>
          <div className="stat-grid">
            <Stat value={t.total_users} label="Total users" />
            <Stat value={t.active_users_7d} label="Active users (7 days)" />
            <Stat value={t.total_documents} label="Documents" />
            <Stat value={mb(t.total_storage_bytes)} label="Storage used" />
            <Stat value={t.ai_questions} label="AI questions" />
            <Stat value={t.ai_requests_today} label="AI requests today" />
            <Stat value={t.tokens_total.toLocaleString()} label="Tokens used" />
            <Stat value={t.total_chunks} label="Indexed chunks" />
          </div>

          <div className="panel">
            <h2>Document processing</h2>
            <div className="fx-chips">
              <span className="fx-chip fx-chip--add">{t.docs_ready} ready</span>
              <span className="fx-chip fx-chip--mod">{t.docs_processing} processing</span>
              <span className="fx-chip fx-chip--del">{t.docs_failed} failed</span>
              <span className="fx-chip">{t.docs_ocr} used OCR</span>
              <span className="fx-chip">{t.edits_versions} edited versions</span>
            </div>
            {stats.failedJobs.length > 0 && (
              <div className="fx-table-wrap"><table className="fx-table"><thead><tr><th>Document</th><th>User</th><th>Error</th><th>When</th></tr></thead>
                <tbody>{stats.failedJobs.map((j) => <tr key={j.id}><td>{j.file_name}</td><td>{j.email}</td><td>{j.error_message}</td><td>{new Date(j.created_at).toLocaleString()}</td></tr>)}</tbody></table></div>
            )}
          </div>

          <div className="panel">
            <h2>AI usage</h2>
            <div className="fx-table-wrap"><table className="fx-table"><thead><tr><th>Type</th><th>Requests</th><th>Tokens</th></tr></thead>
              <tbody>{stats.usageByType.map((u) => <tr key={u.request_type}><td>{u.request_type}</td><td>{u.requests}</td><td>{u.tokens.toLocaleString()}</td></tr>)}</tbody></table></div>
          </div>

          <div className="panel">
            <h2>System</h2>
            <div className="fx-chips">
              <span className={`fx-chip ${sys.ollama.reachable ? 'fx-chip--add' : 'fx-chip--del'}`}>Ollama {sys.ollama.reachable ? 'reachable' : 'unreachable'}</span>
              <span className="fx-chip">LLM {sys.llmModel}</span>
              <span className="fx-chip">Embeddings {sys.embeddingModel} ({sys.embeddingDimensions}d)</span>
              <span className="fx-chip">Uptime {Math.round(sys.uptimeSeconds / 60)} min</span>
              <span className="fx-chip">Memory {sys.memoryMb} MB</span>
              <span className="fx-chip">Node {sys.node}</span>
            </div>
          </div>
        </>
      )}

      <div className="panel">
        <h2>Users ({users.total})</h2>
        <form className="fx-inline-form" onSubmit={(e) => { e.preventDefault(); loadUsers(search); }}>
          <input placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="btn btn--secondary">Search</button>
        </form>
        <div className="fx-table-wrap"><table className="fx-table">
          <thead><tr><th>User</th><th>Role</th><th>Documents</th><th>Storage</th><th>AI requests</th><th>Last active</th><th></th></tr></thead>
          <tbody>{users.users.map((u) => (
            <tr key={u.id}><td>{u.name || '—'}<div className="text-muted fx-small">{u.email}</div></td><td>{u.role}</td><td>{u.documents}</td><td>{mb(u.storage_bytes)}</td><td>{u.ai_requests}</td>
              <td>{u.last_active ? new Date(u.last_active).toLocaleDateString() : '—'}</td>
              <td><button className="btn btn--secondary" onClick={() => setEditing(u)}>Limits</button></td></tr>
          ))}</tbody></table></div>
        {editing && <LimitsEditor user={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); loadUsers(search); }} />}
      </div>
    </div>
  );
}
