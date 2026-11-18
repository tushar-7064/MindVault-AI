import { useEffect, useState } from 'react';
import api from '../services/api';
import Loader from '../components/Loader';
import ErrorBanner from '../components/ErrorBanner';
import './Usage.css';

function formatNumber(value) {
  return Number(value ?? 0).toLocaleString();
}

function formatStorage(bytes) {
  const value = Number(bytes ?? 0);

  if (value < 1024) return `${value} B`;
  if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`;

  return `${(value / 1048576).toFixed(1)} MB`;
}

function UsageLimit({ label, used, max, usedText, maxText, icon }) {
  const current = Number(used ?? 0);
  const limit = Number(max ?? 0);
  const percentage = limit > 0
    ? Math.min(100, Math.max(0, (current / limit) * 100))
    : 0;

  const isFull = limit > 0 && current >= limit;

  return (
    <div className="usage-limit">
      <div className="usage-limit__top">
        <div className="usage-limit__label">
          <span className="usage-limit__icon" aria-hidden="true">
            {icon}
          </span>

          <div>
            <h3>{label}</h3>
            <p>
              {usedText} of {maxText} used
            </p>
          </div>
        </div>

        <span
          className={`usage-limit__percentage ${isFull ? 'usage-limit__percentage--full' : ''
            }`}
        >
          {Math.round(percentage)}%
        </span>
      </div>

      <div
        className="usage-limit__track"
        role="progressbar"
        aria-label={`${label} usage`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percentage)}
      >
        <div
          className={`usage-limit__fill ${isFull ? 'usage-limit__fill--full' : ''
            }`}
          style={{ width: `${percentage}%` }}
        />
      </div>

      <div className="usage-limit__footer">
        <span>Used: {usedText}</span>
        <span>Limit: {maxText}</span>
      </div>
    </div>
  );
}

function UsageStat({ icon, value, label, description }) {
  return (
    <article className="usage-stat">
      <div className="usage-stat__top">
        <span className="usage-stat__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="usage-stat__indicator">Account metric</span>
      </div>

      <div className="usage-stat__value">{value}</div>
      <h3 className="usage-stat__label">{label}</h3>
      <p className="usage-stat__description">{description}</p>
    </article>
  );
}

export default function Usage() {
  const [stats, setStats] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadUsage() {
      try {
        const res = await api.get('/auth/me');
        const data = res?.data?.data;

        if (!data) {
          throw new Error('Unable to load your account usage information.');
        }

        if (active) {
          setStats(data.stats ?? {});
          setAccount(data);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(
            err?.response?.data?.message ||
            err.message ||
            'Failed to load usage information.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadUsage();

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="usage-page usage-page--loading">
        <Loader label="Loading usage..." />
      </div>
    );
  }

  const usage = account?.usage ?? {};
  const limits = account?.limits ?? {};

  const documents = Number(usage.documents ?? 0);
  const maxDocuments = Number(limits.max_documents ?? 0);

  const storage = Number(usage.storage_bytes ?? 0);
  const maxStorage = Number(limits.max_storage_bytes ?? 0);

  const aiRequests = Number(usage.ai_requests_today ?? 0);
  const maxAiRequests = Number(limits.max_ai_requests_per_day ?? 0);

  return (
    <main className="usage-page">
      <header className="usage-header">
        <div className="usage-header__content">
          <span className="usage-eyebrow">
            MINDVAULT WORKSPACE
          </span>

          <h1>Usage &amp; Plan</h1>

          <p>
            Monitor your account activity, storage, and AI usage
            from one place.
          </p>
        </div>

        <div className="usage-header__badge" aria-hidden="true">
          <span>✦</span>
        </div>
      </header>

      {error && (
        <div className="usage-error">
          <ErrorBanner message={error} />
        </div>
      )}

      <section className="usage-section" aria-labelledby="plan-heading">
        <div className="usage-section__heading">
          <div>
            <span className="usage-eyebrow">SUBSCRIPTION</span>
            <h2 id="plan-heading">Your current plan</h2>
            <p>Details about your active MindVault account plan.</p>
          </div>
        </div>

        <article className="usage-plan">
          <div className="usage-plan__main">
            <div className="usage-plan__icon" aria-hidden="true">
              ✦
            </div>

            <div>
              <span className="usage-plan__caption">CURRENT PLAN</span>
              <h3>Free Tier</h3>
              <p>
                Access document uploads, AI-powered chat, and your
                knowledge workspace.
              </p>
            </div>
          </div>

          <span className="usage-status">
            <span className="usage-status__dot" />
            Active
          </span>
        </article>
      </section>

      <section className="usage-section" aria-labelledby="limits-heading">
        <div className="usage-section__heading">
          <div>
            <span className="usage-eyebrow">RESOURCE MONITOR</span>
            <h2 id="limits-heading">Usage limits</h2>
            <p>Track how much of your available capacity you have used.</p>
          </div>
        </div>

        <div className="usage-limits-grid">
          <UsageLimit
            label="Documents"
            used={documents}
            max={maxDocuments}
            usedText={formatNumber(documents)}
            maxText={formatNumber(maxDocuments)}
            icon="▤"
          />

          <UsageLimit
            label="Storage"
            used={storage}
            max={maxStorage}
            usedText={formatStorage(storage)}
            maxText={formatStorage(maxStorage)}
            icon="▱"
          />

          <UsageLimit
            label="AI requests today"
            used={aiRequests}
            max={maxAiRequests}
            usedText={formatNumber(aiRequests)}
            maxText={formatNumber(maxAiRequests)}
            icon="✧"
          />
        </div>

        <div className="usage-note">
          <span className="usage-note__icon" aria-hidden="true">ⓘ</span>
          <p>
            Usage limits are controlled by server configuration or an
            administrator. Uploads and AI requests may be blocked when
            their respective limits are reached.
          </p>
        </div>
      </section>

      <section className="usage-section" aria-labelledby="activity-heading">
        <div className="usage-section__heading">
          <div>
            <span className="usage-eyebrow">YOUR ACTIVITY</span>
            <h2 id="activity-heading">Workspace overview</h2>
            <p>A summary of your documents and AI activity.</p>
          </div>
        </div>

        <div className="usage-stats-grid">
          <UsageStat
            icon="▤"
            value={formatNumber(stats?.total_documents)}
            label="Documents stored"
            description="Documents in your knowledge base"
          />

          <UsageStat
            icon="✧"
            value={formatNumber(stats?.total_questions)}
            label="AI questions asked"
            description="Questions recorded by your account"
          />

          <UsageStat
            icon="☷"
            value={formatNumber(stats?.total_conversations)}
            label="Conversations"
            description="Chat conversations in your workspace"
          />

          <UsageStat
            icon="⌘"
            value={formatNumber(usage.tokens_total)}
            label="AI tokens used"
            description="Total AI tokens recorded"
          />

          <UsageStat
            icon="◷"
            value={formatNumber(usage.processing_now)}
            label="Processing now"
            description="Documents currently being processed"
          />

          <UsageStat
            icon="▧"
            value={formatNumber(usage.ocr_documents)}
            label="OCR documents"
            description="Documents counted in OCR usage"
          />
        </div>
      </section>

      <footer className="usage-footer">
        <span className="usage-footer__icon" aria-hidden="true">✦</span>
        <p>
          Your knowledge workspace, your insights. Keep track of your
          resources as your MindVault grows.
        </p>
      </footer>
    </main>
  );
}