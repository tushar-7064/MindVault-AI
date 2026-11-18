import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, useSearchParams, useLocation, Link, useNavigate } from 'react-router-dom';
import DocumentOrganizer from '../components/DocumentOrganizer';
import SummaryPanel from '../components/SummaryPanel';
import VersionHistory from '../components/VersionHistory';
import SharePanel from '../components/SharePanel';
import { reprocessDocument, errorMessage } from '../services/featureService';
import ReactMarkdown from 'react-markdown';
import { getDocument } from '../services/documentService';
import { runAiAction } from '../services/chatService';
import StatusBadge from '../components/StatusBadge';
import Loader from '../components/Loader';
import ErrorBanner from '../components/ErrorBanner';
import DocumentPagePoints from '../components/DocumentPagePoints';
import { getActiveChatId } from '../utils/chatSession';

import './DocumentDetails.css';

const ACTIONS = [
  { key: 'summarize', label: '📝 Summarize', desc: 'Concise executive overview' },
  { key: 'explain', label: '💡 Explain in Simple Terms', desc: 'Clear beginner-friendly explanation' },
  { key: 'quiz', label: '❓ Generate Practice Quiz', desc: 'Test questions with answers' },
  { key: 'interview-questions', label: '💼 Interview Questions', desc: 'Top technical questions asked by employers' },
];

/** Formats raw extracted text into clean, readable Markdown with headings, bullets and code blocks */
function formatPageMarkdown(rawText = '') {
  if (!rawText) return '';
  let text = String(rawText)
    .replace(/MySQL Complete Revision GuidePage \d+/gi, '')
    .trim();

  // Convert numbered headings like "4. Data Types HIGH" or "13. JOINS MUST" to Markdown headings
  text = text.replace(
    /(?:^|\n)(\d+\.\s*[A-Za-z0-9\s,/()\-]+?)(?:\s+(?:MUST|HIGH|GOOD|BASIC))(?:\s+|$)/gi,
    '\n\n### $1\n\n'
  );

  // Convert sub-sections like "In simple words", "Purpose / Use", "Key points" to bold subheadings
  text = text.replace(
    /(?:^|\n)(In simple words|Purpose \/ Use|Where it is used|Key points|Corporate view|Sample Data Used in Examples|Database Fundamentals \(Quick Glossary\))\s*[:\-]?\s*/gi,
    '\n\n**$1:** '
  );

  // Ensure dashed bullet points are on their own lines
  text = text.replace(/([^\n])\s*-\s+([A-Z0-9])/g, '$1\n- $2');

  // Format standalone SQL statements inside fenced code blocks
  text = text.replace(
    /((?:CREATE TABLE|ALTER TABLE|CREATE DATABASE|USE |SELECT |INSERT INTO|UPDATE |DELETE FROM|START TRANSACTION|DROP TABLE|TRUNCATE )[\s\S]*?;)/g,
    '\n\n```sql\n$1\n```\n\n'
  );

  return text;
}

export default function DocumentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const citedPage = Number(searchParams.get('page')) || null;

  const activeChatId =
    location.state?.conversationId ||
    getActiveChatId() ||
    null;

  // Track source route dynamically (router state or query param 'from')
  const fromSource = (
    location.state?.from ||
    searchParams.get('from') ||
    (location.state?.fromChat ? 'chat' : '') ||
    ''
  ).toLowerCase();

  const handleBack = useCallback(() => {
    if (fromSource === 'compare') {
      navigate('/compare');
    } else if (fromSource === 'chat') {
      navigate(activeChatId ? `/chat/${activeChatId}` : '/chat');
    } else if (fromSource === 'search') {
      navigate('/search');
    } else if (fromSource === 'dashboard') {
      navigate('/dashboard');
    } else {
      // Default fallback
      if (window.history.state && window.history.state.idx > 0) {
        navigate(-1);
      } else {
        navigate('/documents');
      }
    }
  }, [fromSource, activeChatId, navigate]);

  const backButtonLabel = useMemo(() => {
    if (fromSource === 'compare') return '← Back to Compare Documents';
    if (fromSource === 'chat') return '← Back to Chat';
    if (fromSource === 'search') return '← Back to Search';
    if (fromSource === 'dashboard') return '← Back to Dashboard';
    return '← Back to Documents';
  }, [fromSource]);

  const [document, setDocument] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeAction, setActiveAction] = useState(null);
  const [actionResult, setActionResult] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [copiedAction, setCopiedAction] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [activeTab, setActiveTab] = useState('reader');
  const [selectedPage, setSelectedPage] = useState(citedPage || 1);
  const [versionKey, setVersionKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await getDocument(id);
      setDocument(data.document);
      setDownloadUrl(data.downloadUrl);
    } catch (err) {
      setError(err.message || 'Failed to load document');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (citedPage) {
      setSelectedPage(citedPage);
      setActiveTab('reader');
    }
  }, [citedPage]);

  useEffect(() => {
    if (document && (document.status === 'uploading' || document.status === 'processing')) {
      const interval = setInterval(load, 3000);
      return () => clearInterval(interval);
    }
    return undefined;
  }, [document, load]);

  const totalPages = useMemo(() => {
    return document?.totalPages || document?.pages?.length || 1;
  }, [document]);

  const currentPageData = useMemo(() => {
    if (!document?.pages || document.pages.length === 0) return null;
    return (
      document.pages.find((p) => p.pageNumber === selectedPage) ||
      document.pages[0]
    );
  }, [document, selectedPage]);

  const handlePageChange = (newPage) => {
    const pageNum = Math.max(1, Math.min(newPage, totalPages));
    setSelectedPage(pageNum);
    setSearchParams({ page: pageNum });
  };

  async function handleAction(actionKey) {
    setActiveAction(actionKey);
    setActionLoading(true);
    setActionResult('');
    setError('');
    try {
      const result = await runAiAction(actionKey, id);
      setActionResult(result);
    } catch (err) {
      setError(err.message || 'Action generation failed');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReprocess() {
    setError('');
    setReprocessing(true);
    try {
      await reprocessDocument(id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setReprocessing(false);
    }
  }

  const handleCopyResult = async () => {
    if (!actionResult) return;
    try {
      await navigator.clipboard.writeText(actionResult);
      setCopiedAction(true);
      setTimeout(() => setCopiedAction(false), 2000);
    } catch (err) {
      console.error('Failed to copy action text:', err);
    }
  };

  const handleVersionChange = () => {
    setVersionKey((k) => k + 1);
    load();
  };

  const getFileIcon = (type = '', name = '') => {
    const ext = (type || name.split('.').pop() || '').toLowerCase();
    if (ext.includes('pdf')) return '📕';
    if (ext.includes('doc')) return '📘';
    if (ext.includes('txt') || ext.includes('md')) return '📝';
    return '📄';
  };

  const formatFileSize = (bytes) => {
    if (!bytes || bytes === 0) return '0 KB';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(2)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  if (loading) {
    return (
      <div className="doc-details-page">
        <Loader label="Loading document details..." />
      </div>
    );
  }

  if (!document) {
    return (
      <div className="doc-details-page">
        <div className="doc-details-nav">
          <button
            type="button"
            className="doc-back-link"
            onClick={handleBack}
            title={backButtonLabel}
          >
            {backButtonLabel}
          </button>
        </div>
        <ErrorBanner message={error || 'Document not found'} />
      </div>
    );
  }

  const fileTypeUpper = (document.file_type || document.file_name?.split('.').pop() || 'FILE').toUpperCase();

  return (
    <div className="doc-details-page">
      {/* ---------- Top Navigation ---------- */}
      <div className="doc-details-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="doc-back-link"
            onClick={handleBack}
            title={backButtonLabel}
          >
            {backButtonLabel}
          </button>
        </div>

        <div className="doc-quick-actions">
          {fromSource !== 'chat' && (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => navigate(activeChatId ? `/chat/${activeChatId}` : '/chat')}
              title="Open AI Chat assistant"
            >
              💬 Open AI Chat
            </button>
          )}
          {downloadUrl && (
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn--secondary"
              title="Download original file"
            >
              📥 Download File
            </a>
          )}
        </div>
      </div>

      {/* ---------- Citation Spotlight Banner (when opened from chat citation) ---------- */}
      {citedPage && (
        <div className="doc-citation-banner">
          <div className="doc-citation-info">
            <div className="doc-citation-icon">📌</div>
            <div>
              <div className="doc-citation-title">
                Cited Reference: Page {citedPage}
              </div>
              <div className="doc-citation-desc">
                This document page was referenced by MindVault AI to answer your question. You can read the extracted page content below.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            {downloadUrl && document.file_type === 'pdf' && (
              <a
                href={`${downloadUrl}#page=${citedPage}`}
                target="_blank"
                rel="noreferrer"
                className="doc-citation-btn"
              >
                📖 Open Page {citedPage} in PDF
              </a>
            )}
          </div>
        </div>
      )}

      {/* ---------- Error Alert ---------- */}
      {error && <ErrorBanner message={error} />}

      {/* ---------- Main Document Hero Card ---------- */}
      <div className="doc-hero-card">
        <div className="doc-hero-top">
          <div className="doc-hero-identity">
            <div className="doc-file-avatar">
              {getFileIcon(document.file_type, document.file_name)}
            </div>
            <div className="doc-hero-title-box">
              <h1 className="doc-hero-title">
                {document.file_name}
                <span className="doc-ext-badge">{fileTypeUpper}</span>
              </h1>
              <div className="doc-hero-sub">
                <span>Version {document.current_version || 1}</span>
                <span>•</span>
                <span>{totalPages} page{totalPages > 1 ? 's' : ''}</span>
                <span>•</span>
                <span>{formatFileSize(document.file_size)}</span>
                {document.category && (
                  <>
                    <span>•</span>
                    <span className="fx-chip fx-chip--tag" style={{ padding: '2px 8px', fontSize: '11px' }}>
                      {document.category}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <StatusBadge status={document.status} />
            <button
              type="button"
              className="btn btn--primary"
              onClick={() =>
                navigate(activeChatId ? `/chat/${activeChatId}` : '/chat', {
                  state: { selectedDocId: document.id },
                })
              }
              style={{ fontSize: '13px', padding: '8px 14px' }}
            >
              💬 Ask AI Questions
            </button>
          </div>
        </div>

        {/* Failed Status Notice & Retry */}
        {document.status === 'failed' && (
          <div style={{ marginBottom: '16px' }}>
            <ErrorBanner
              message={`Processing failed: ${document.error_message || 'Unexpected connection error during processing.'}`}
            />
            <button
              className="btn btn--primary"
              style={{ marginTop: '10px' }}
              onClick={handleReprocess}
              disabled={reprocessing}
            >
              {reprocessing ? '⏳ Retrying...' : '🔄 Retry Processing Now'}
            </button>
          </div>
        )}
      </div>

      {/* ---------- Tab Navigation ---------- */}
      <div className="doc-tabs-nav">
        <button
          type="button"
          className={`doc-tab-btn ${activeTab === 'reader' ? 'active' : ''}`}
          onClick={() => setActiveTab('reader')}
        >
          📖 Document Reader {citedPage ? `(Page ${citedPage})` : ''}
        </button>
        <button
          type="button"
          className={`doc-tab-btn ${activeTab === 'ai' ? 'active' : ''}`}
          onClick={() => setActiveTab('ai')}
        >
          🤖 AI Summary & Actions
        </button>
        <button
          type="button"
          className={`doc-tab-btn ${activeTab === 'manage' ? 'active' : ''}`}
          onClick={() => setActiveTab('manage')}
        >
          ⚙️ Manage & Settings
        </button>
      </div>

      {/* Processing Indicator */}
      {document.status === 'processing' && (
        <div className="panel">
          <Loader
            label={
              document.processing_stage === 'ocr'
                ? 'Reading scanned pages with OCR...'
                : 'Processing document — extracting text, chunking, and generating embeddings...'
            }
          />
        </div>
      )}

      {/* ========================================================
          TAB 1: DOCUMENT READER (PROPER PAGE READER)
      ======================================================== */}
      {activeTab === 'reader' && (
        <div className="doc-reader-panel">
          {/* Reader Top Controls */}
          <div className="doc-reader-toolbar">
            <div className="doc-reader-nav-controls">
              <button
                type="button"
                className="btn btn--secondary doc-reader-btn"
                onClick={() => handlePageChange(selectedPage - 1)}
                disabled={selectedPage <= 1}
                title="Go to previous page"
              >
                ← Previous Page
              </button>

              <div className="doc-reader-page-indicator">
                <span>Page</span>
                <select
                  value={selectedPage}
                  onChange={(e) => handlePageChange(Number(e.target.value))}
                  className="doc-page-select"
                >
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <span>of {totalPages}</span>
              </div>

              <button
                type="button"
                className="btn btn--secondary doc-reader-btn"
                onClick={() => handlePageChange(selectedPage + 1)}
                disabled={selectedPage >= totalPages}
                title="Go to next page"
              >
                Next Page →
              </button>
            </div>

            <div className="doc-reader-actions">
              {citedPage === selectedPage && (
                <span className="doc-citation-tag">
                  📌 Active Citation
                </span>
              )}

              {downloadUrl && document.file_type === 'pdf' && (
                <a
                  href={`${downloadUrl}#page=${selectedPage}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn--secondary doc-reader-btn"
                  title="View this page in original PDF"
                >
                  📄 View PDF Page {selectedPage}
                </a>
              )}

              <button
                type="button"
                className="btn btn--secondary doc-reader-btn"
                onClick={() =>
                  navigate(activeChatId ? `/chat/${activeChatId}` : '/chat', {
                    state: { selectedDocId: document.id, page: selectedPage },
                  })
                }
                title="Ask question about this document in AI Chat"
              >
                💬 Ask about Page {selectedPage}
              </button>
            </div>
          </div>

          {/* Page Content Card */}
          <div className="doc-page-container">
            <div className="doc-page-header">
              <div className="doc-page-title-box">
                <span className="doc-page-badge">PAGE {selectedPage}</span>
                {currentPageData?.sections?.length > 0 && (
                  <span className="doc-section-badge">
                    🔖 {currentPageData.sections.join(' · ')}
                  </span>
                )}
              </div>
              <span className="doc-page-meta-text">
                {currentPageData?.chunks?.length || 1} indexed chunk{currentPageData?.chunks?.length > 1 ? 's' : ''}
              </span>
            </div>

            <div className="doc-page-body">
              {currentPageData?.text ? (
                <DocumentPagePoints
                  rawText={currentPageData.text}
                  pageNumber={selectedPage}
                  documentId={document.id}
                  activeChatId={activeChatId}
                />
              ) : (
                <div className="doc-page-empty">
                  <p>No extracted text available for Page {selectedPage}.</p>
                  {downloadUrl && (
                    <a
                      href={downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--primary"
                      style={{ marginTop: '12px' }}
                    >
                      Download Original File
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: AI SUMMARY & ACTIONS
      ======================================================== */}
      {activeTab === 'ai' && document.status === 'ready' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <SummaryPanel documentId={id} version={document.current_version} />

          <div className="panel">
            <h2>⚡ Instant AI Actions</h2>
            <p className="text-muted">
              Run automated intelligence workflows on this document to generate summaries, explanations, study quizzes, or technical interview questions.
            </p>

            <div className="action-buttons">
              {ACTIONS.map((a) => (
                <button
                  key={a.key}
                  type="button"
                  className={`btn ${activeAction === a.key ? 'btn--primary' : 'btn--secondary'}`}
                  onClick={() => handleAction(a.key)}
                  disabled={actionLoading}
                >
                  {a.label}
                </button>
              ))}
            </div>

            {actionLoading && (
              <div style={{ marginTop: '16px' }}>
                <Loader label="Generating intelligent analysis from document text..." />
              </div>
            )}

            {actionResult && (
              <div className="ai-result">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase' }}>
                    AI Generated Analysis
                  </span>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    style={{ padding: '4px 10px', fontSize: '11px' }}
                    onClick={handleCopyResult}
                  >
                    {copiedAction ? '✓ Copied!' : '📋 Copy Result'}
                  </button>
                </div>
                <ReactMarkdown>{actionResult}</ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 3: MANAGE & SETTINGS (ORGANIZER, VERSIONS, SHARING)
      ======================================================== */}
      {activeTab === 'manage' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <DocumentOrganizer document={document} onChange={load} />

          {(document.status === 'ready' || document.current_version > 1) && (
            <VersionHistory
              documentId={id}
              refreshKey={versionKey}
              onChanged={handleVersionChange}
            />
          )}

          <SharePanel documentId={id} />

          <div className="panel" style={{ marginTop: '10px' }}>
            <h3>🔄 Re-index Document</h3>
            <p className="text-muted" style={{ fontSize: '13px' }}>
              If you updated this document or want to regenerate vector embeddings and search indexes:
            </p>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleReprocess}
              disabled={reprocessing || document.status === 'processing'}
              style={{ marginTop: '8px' }}
            >
              {reprocessing ? '⏳ Reprocessing…' : '🔄 Re-extract & Re-index'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
