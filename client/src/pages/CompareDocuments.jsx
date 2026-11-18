import { useEffect, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { listDocuments } from "../services/documentService";
import { compareDocuments } from "../services/comparisonService";
import DiffView from "../components/DiffView";
import {
  getCompareSession,
  saveCompareSession,
  clearCompareSession,
} from "../utils/compareSession";
import "./CompareDocuments.css";

function cleanComparison(text) {
  if (typeof text !== "string") return "";

  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<think>[\s\S]*$/gi, "")
    .replace(/^\s*```(?:markdown|md|text)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();
}

export default function CompareDocuments() {
  const savedSession = useMemo(() => getCompareSession(), []);

  const [documents, setDocuments] = useState([]);
  const [documentA, setDocumentA] = useState(() => savedSession?.documentA || "");
  const [documentB, setDocumentB] = useState(() => savedSession?.documentB || "");

  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState(() => savedSession?.activeTab || "structured"); // 'structured' | 'diff' | 'markdown'

  const [result, setResult] = useState(() => savedSession?.result || "");
  const [analysis, setAnalysis] = useState(() => savedSession?.analysis || null);
  const [diff, setDiff] = useState(() => savedSession?.diff || null);
  const [names, setNames] = useState(() => savedSession?.names || {
    a: "Document A",
    b: "Document B",
  });
  const [docDetails, setDocDetails] = useState(() => savedSession?.docDetails || { a: null, b: null });
  const [error, setError] = useState("");

  useEffect(() => {
    loadDocuments();
  }, []);

  async function loadDocuments() {
    try {
      setLoading(true);
      setError("");

      const response = await listDocuments();

      const docs =
        response?.data?.documents ||
        response?.documents ||
        [];

      const readyDocuments = docs.filter(
        (doc) => doc.status === "ready"
      );

      setDocuments(readyDocuments);
    } catch (err) {
      console.error("Failed to load documents:", err);

      setError(
        err?.response?.data?.message ||
        "Failed to load documents."
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSelectDocA(id) {
    setDocumentA(id);
    const curr = getCompareSession() || {};
    saveCompareSession({ ...curr, documentA: id });
  }

  function handleSelectDocB(id) {
    setDocumentB(id);
    const curr = getCompareSession() || {};
    saveCompareSession({ ...curr, documentB: id });
  }

  function handleSwap() {
    const nextA = documentB;
    const nextB = documentA;
    setDocumentA(nextA);
    setDocumentB(nextB);
    const curr = getCompareSession() || {};
    saveCompareSession({ ...curr, documentA: nextA, documentB: nextB });
  }

  function handleTabChange(tab) {
    setActiveTab(tab);
    const curr = getCompareSession();
    if (curr) {
      saveCompareSession({ ...curr, activeTab: tab });
    }
  }

  function handleClearComparison() {
    clearCompareSession();
    setDocumentA("");
    setDocumentB("");
    setResult("");
    setAnalysis(null);
    setDiff(null);
    setNames({ a: "Document A", b: "Document B" });
    setDocDetails({ a: null, b: null });
    setError("");
    setActiveTab("structured");
  }

  async function handleCompare() {
    setError("");
    setResult("");
    setAnalysis(null);
    setDiff(null);

    if (!documentA || !documentB) {
      setError("Please select both documents to begin comparison.");
      return;
    }

    if (documentA === documentB) {
      setError("Please select two different documents.");
      return;
    }

    try {
      setComparing(true);

      const response = await compareDocuments(
        documentA,
        documentB
      );

      const comparison = cleanComparison(
        response?.data?.comparison || ""
      );

      if (!comparison && !response?.data?.analysis) {
        throw new Error(
          "No comparison result received. Please try again."
        );
      }

      const newAnalysis = response?.data?.analysis || null;
      const newDiff = response?.data?.diff || null;
      const newNames = {
        a:
          response?.data?.documentA?.fileName ||
          "Document A",
        b:
          response?.data?.documentB?.fileName ||
          "Document B",
      };
      const newDocDetails = {
        a: response?.data?.documentA || null,
        b: response?.data?.documentB || null,
      };

      setResult(comparison);
      setAnalysis(newAnalysis);
      setDiff(newDiff);
      setNames(newNames);
      setDocDetails(newDocDetails);
      setActiveTab("structured");

      saveCompareSession({
        documentA,
        documentB,
        result: comparison,
        analysis: newAnalysis,
        diff: newDiff,
        names: newNames,
        docDetails: newDocDetails,
        activeTab: "structured",
      });
    } catch (err) {
      console.error("Comparison failed:", err);

      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Comparison failed. Please try again."
      );
    } finally {
      setComparing(false);
    }
  }

  function handleCopy() {
    if (!result) return;
    navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // Calculate similarity match percentage and word counts
  const matchMetrics = useMemo(() => {
    if (!diff) return null;

    // 1. If backend returned wordStats directly:
    if (diff.wordStats && typeof diff.wordStats.percent === "number") {
      return {
        percent: diff.wordStats.percent,
        matchedWords: diff.wordStats.matched,
        addedWords: diff.wordStats.added,
        removedWords: diff.wordStats.removed,
        paraAdded: diff.stats?.added ?? 0,
        paraRemoved: diff.stats?.removed ?? 0,
        paraModified: diff.stats?.modified ?? 0,
        paraUnchanged: diff.stats?.unchanged ?? 0,
      };
    }

    // 2. Direct computation from blocks (ensures real-time word match even on cached data)
    if (Array.isArray(diff.blocks) && diff.blocks.length > 0) {
      const countWords = (str) => {
        if (!str) return 0;
        try {
          const m = String(str).match(/[\p{L}\p{N}]+/gu);
          return m ? m.length : 0;
        } catch {
          const m = String(str).match(/\S+/g);
          return m ? m.length : 0;
        }
      };

      let matchedWords = 0;
      let addedWords = 0;
      let removedWords = 0;
      let totalWordsA = 0;
      let totalWordsB = 0;

      for (const b of diff.blocks) {
        if (b.type === "equal") {
          const w = countWords(b.a);
          matchedWords += w;
          totalWordsA += w;
          totalWordsB += w;
        } else if (b.type === "added") {
          const w = countWords(b.b);
          addedWords += w;
          totalWordsB += w;
        } else if (b.type === "removed") {
          const w = countWords(b.a);
          removedWords += w;
          totalWordsA += w;
        } else if (b.type === "modified") {
          if (Array.isArray(b.segments)) {
            for (const seg of b.segments) {
              const w = countWords(seg.text);
              if (seg.type === "equal") {
                matchedWords += w;
                totalWordsA += w;
                totalWordsB += w;
              } else if (seg.type === "add") {
                addedWords += w;
                totalWordsB += w;
              } else if (seg.type === "del") {
                removedWords += w;
                totalWordsA += w;
              }
            }
          } else {
            const wa = countWords(b.a);
            const wb = countWords(b.b);
            totalWordsA += wa;
            totalWordsB += wb;
            removedWords += wa;
            addedWords += wb;
          }
        }
      }

      let totalWords = totalWordsA + totalWordsB;

      // If block-by-block comparison yielded 0 matched words but documents have content,
      // calculate true vocabulary overlap across Document A and Document B
      if (matchedWords === 0 && totalWords > 0) {
        const tokenizeWords = (str) => {
          if (!str) return [];
          try {
            const m = String(str).toLowerCase().match(/[\p{L}\p{N}]+/gu);
            return m || [];
          } catch {
            return String(str).toLowerCase().match(/\S+/g) || [];
          }
        };

        const textA = diff.blocks.map((b) => b.a || "").filter(Boolean).join(" ");
        const textB = diff.blocks.map((b) => b.b || "").filter(Boolean).join(" ");
        const wordsA = tokenizeWords(textA);
        const wordsB = tokenizeWords(textB);

        const freqA = {};
        for (const w of wordsA) freqA[w] = (freqA[w] || 0) + 1;
        const freqB = {};
        for (const w of wordsB) freqB[w] = (freqB[w] || 0) + 1;

        let overlap = 0;
        for (const [w, countA] of Object.entries(freqA)) {
          if (freqB[w]) {
            overlap += Math.min(countA, freqB[w]);
          }
        }

        matchedWords = overlap;
        totalWordsA = wordsA.length;
        totalWordsB = wordsB.length;
        addedWords = Math.max(0, totalWordsB - matchedWords);
        removedWords = Math.max(0, totalWordsA - matchedWords);
        totalWords = totalWordsA + totalWordsB;
      }

      const percent = totalWords > 0
        ? Math.min(100, Math.max(0, Math.round((2 * matchedWords / totalWords) * 100)))
        : 100;

      return {
        percent,
        matchedWords,
        addedWords,
        removedWords,
        paraAdded: diff.stats?.added ?? 0,
        paraRemoved: diff.stats?.removed ?? 0,
        paraModified: diff.stats?.modified ?? 0,
        paraUnchanged: diff.stats?.unchanged ?? 0,
      };
    }

    if (diff.stats) {
      const { added = 0, removed = 0, modified = 0, unchanged = 0 } = diff.stats;
      const total = added + removed + modified + unchanged;
      const percent = total === 0 ? 100 : Math.round((unchanged / total) * 100);
      return {
        percent,
        matchedWords: unchanged,
        addedWords: added,
        removedWords: removed,
        paraAdded: added,
        paraRemoved: removed,
        paraModified: modified,
        paraUnchanged: unchanged,
      };
    }

    return null;
  }, [diff]);

  const selectedDocAName =
    documents.find((d) => d.id === documentA)?.file_name || "Document A";
  const selectedDocBName =
    documents.find((d) => d.id === documentB)?.file_name || "Document B";

  const relevance = analysis?.relevanceStatus || "related";

  return (
    <div className="compare-page">
      <div className="compare-header">
        <div>
          <h1>Compare Documents</h1>
          <p>
            Intelligent semantic cross-analysis, topic relevance detection, and visual side-by-side diffing.
          </p>
        </div>
      </div>

      <div className="compare-card">
        <div className="compare-select-group">
          <label htmlFor="document-a">
            <span className="doc-label-badge badge-a">A</span> Document A (Baseline)
          </label>

          <select
            id="document-a"
            value={documentA}
            onChange={(e) => handleSelectDocA(e.target.value)}
            disabled={loading || comparing}
          >
            <option value="">Select baseline document</option>

            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.file_name || doc.fileName || "Document"}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="compare-swap-btn"
          title="Swap Document A & B"
          onClick={handleSwap}
          disabled={loading || comparing || (!documentA && !documentB)}
        >
          <span className="swap-icon">⇄</span>
          <span className="swap-text">VS</span>
        </button>

        <div className="compare-select-group">
          <label htmlFor="document-b">
            <span className="doc-label-badge badge-b">B</span> Document B (Comparison)
          </label>

          <select
            id="document-b"
            value={documentB}
            onChange={(e) => handleSelectDocB(e.target.value)}
            disabled={loading || comparing}
          >
            <option value="">Select comparison document</option>

            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.file_name || doc.fileName || "Document"}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="compare-button"
          onClick={handleCompare}
          disabled={
            loading ||
            comparing ||
            !documentA ||
            !documentB
          }
        >
          {comparing ? (
            <span className="compare-btn-loading">
              <span className="btn-spinner"></span>
              Analyzing...
            </span>
          ) : (
            "Compare Documents"
          )}
        </button>

        {(result || analysis || diff) && (
          <button
            type="button"
            className="compare-clear-btn"
            onClick={handleClearComparison}
            disabled={comparing}
            title="Clear comparison results"
          >
            ✕ Clear
          </button>
        )}
      </div>

      {loading && (
        <div className="compare-message">
          Loading your document vault...
        </div>
      )}

      {documents.length < 2 && !loading && (
        <div className="compare-message warning">
          ⚠️ You need at least two ready documents to compare. Please upload documents first.
        </div>
      )}

      {error && (
        <div className="compare-error">
          <span className="error-icon">⚠️</span>
          <span>{error}</span>
        </div>
      )}

      {comparing && (
        <div className="compare-analyzing-card">
          <div className="analyzing-spinner"></div>
          <h3>Performing Intelligent Document Comparison</h3>
          <p>
            Analyzing <strong>{selectedDocAName}</strong> and <strong>{selectedDocBName}</strong>...
          </p>
          <div className="analyzing-steps">
            <span>✓ Extracting document text & page metadata</span>
            <span>✓ Detecting primary domains & assessing semantic relevance</span>
            <span>✓ Extracting evidence-backed similarities & differences</span>
            <span>⚡ Computing word-level paragraph diffs</span>
          </div>
        </div>
      )}

      {(analysis || result || diff) && !comparing && (
        <div className="compare-results-container">
          {/* Top Metrics & Relevance Banner */}
          <div className="compare-metrics-bar">
            {/* Relevance Badge */}
            <div className={`relevance-badge ${relevance}`}>
              <span className="rel-icon">
                {relevance === "unrelated" ? "⚠️" : relevance === "partially_related" ? "⚡" : "✅"}
              </span>
              <span className="rel-text">
                {relevance === "unrelated"
                  ? "Unrelated Topics"
                  : relevance === "partially_related"
                  ? "Partially Related"
                  : "Directly Comparable"}
              </span>
            </div>

            <div className="metric-divider"></div>

            {/* Match percentage */}
            {matchMetrics && (
              <div className="metric-similarity">
                <span className="metric-sim-label">Word Match</span>
                <span className="metric-sim-val">{matchMetrics.percent}%</span>
              </div>
            )}

            <div className="metric-divider"></div>

            {/* Chips */}
            {matchMetrics && (
              <div className="metric-chips">
                <span className="metric-chip chip-equal" title="Matched words between both documents">
                  <strong>{matchMetrics.matchedWords}</strong> Matched Words
                </span>
                <span className="metric-chip chip-add" title="Words added in Document B">
                  <strong>+{matchMetrics.addedWords}</strong> Added
                </span>
                <span className="metric-chip chip-del" title="Words removed from Document A">
                  <strong>−{matchMetrics.removedWords}</strong> Removed
                </span>
                {matchMetrics.paraModified > 0 && (
                  <span className="metric-chip chip-mod" title="Modified paragraphs">
                    <strong>~{matchMetrics.paraModified}</strong> Modified Paras
                  </span>
                )}
              </div>
            )}

            {/* View Switcher Tabs */}
            <div className="compare-view-tabs">
              <button
                type="button"
                className={`tab-btn ${activeTab === "structured" ? "active" : ""}`}
                onClick={() => handleTabChange("structured")}
              >
                📊 Structured Comparison
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === "diff" ? "active" : ""}`}
                onClick={() => handleTabChange("diff")}
              >
                ↔️ Paragraph Diff
              </button>
              <button
                type="button"
                className={`tab-btn ${activeTab === "markdown" ? "active" : ""}`}
                onClick={() => handleTabChange("markdown")}
              >
                📝 Full Report
              </button>
            </div>
          </div>

          {/* =========================================================
              TAB 1: STRUCTURED COMPARISON (DEFAULT)
              ========================================================= */}
          {activeTab === "structured" && (
            <div className="compare-structured-view">
              {/* If UNRELATED: Special Banner & Guidance */}
              {relevance === "unrelated" && (
                <div className="unrelated-alert-card">
                  <div className="unrelated-alert-header">
                    <span className="unrelated-icon">⚠️</span>
                    <div>
                      <h2>Documents are not directly comparable</h2>
                      <p>
                        Direct topic-by-topic comparison is limited because both documents belong to fundamentally different subjects.
                      </p>
                    </div>
                  </div>

                  {analysis?.unrelatedNotice?.reason && (
                    <div className="unrelated-reason-box">
                      <strong>Why comparison is limited:</strong>
                      <p>{analysis.unrelatedNotice.reason}</p>
                    </div>
                  )}

                  {analysis?.unrelatedNotice?.suggestions?.length > 0 && (
                    <div className="unrelated-suggestions">
                      <h4>What you can do instead:</h4>
                      <div className="suggestions-grid">
                        {analysis.unrelatedNotice.suggestions.map((sug, idx) => (
                          <div key={idx} className="suggestion-card">
                            <span className="sug-bullet">✦</span>
                            <span>{sug}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 1. DOCUMENT OVERVIEW */}
              <div className="structured-section">
                <div className="section-title-bar">
                  <span className="sec-icon">📄</span>
                  <h3>1. Document Overview</h3>
                </div>

                <div className="doc-overview-grid">
                  <div className="doc-overview-card card-a">
                    <div className="doc-overview-header">
                      <span className="doc-label-badge badge-a">A</span>
                      <h4>{names.a}</h4>
                    </div>
                    {analysis?.documentA?.mainTopic && (
                      <div className="topic-chip-wrapper">
                        <span className="topic-label">Primary Subject:</span>
                        <span className="topic-chip topic-a">{analysis.documentA.mainTopic}</span>
                      </div>
                    )}
                    <p className="doc-summary-text">
                      {analysis?.documentA?.summary || "Document A analyzed."}
                    </p>
                    <Link
                      to={`/documents/${documentA}?from=compare`}
                      state={{ from: 'compare' }}
                      className="view-doc-link"
                    >
                      📖 Open Document A Reader ↗
                    </Link>
                  </div>

                  <div className="doc-overview-card card-b">
                    <div className="doc-overview-header">
                      <span className="doc-label-badge badge-b">B</span>
                      <h4>{names.b}</h4>
                    </div>
                    {analysis?.documentB?.mainTopic && (
                      <div className="topic-chip-wrapper">
                        <span className="topic-label">Primary Subject:</span>
                        <span className="topic-chip topic-b">{analysis.documentB.mainTopic}</span>
                      </div>
                    )}
                    <p className="doc-summary-text">
                      {analysis?.documentB?.summary || "Document B analyzed."}
                    </p>
                    <Link
                      to={`/documents/${documentB}?from=compare`}
                      state={{ from: 'compare' }}
                      className="view-doc-link"
                    >
                      📖 Open Document B Reader ↗
                    </Link>
                  </div>
                </div>
              </div>

              {/* 2. SIMILARITIES (Only if related or has points) */}
              <div className="structured-section">
                <div className="section-title-bar">
                  <span className="sec-icon">🤝</span>
                  <h3>2. Key Similarities</h3>
                </div>

                {analysis?.similarities?.length > 0 ? (
                  <div className="similarities-list">
                    {analysis.similarities.map((item, idx) => (
                      <div key={idx} className="similarity-card">
                        <div className="similarity-header">
                          <span className="sim-bullet">✓</span>
                          <h4>{item.topic}</h4>
                        </div>
                        <p className="similarity-desc">{item.description}</p>

                        <div className="evidence-grid">
                          {item.evidenceA && (
                            <div className="evidence-box box-a">
                              <div className="evidence-meta">
                                <span className="evidence-doc-tag tag-a">Doc A</span>
                                {item.evidenceA.page && (
                                  <Link
                                    to={`/documents/${documentA}?page=${item.evidenceA.page}&from=compare`}
                                    state={{ from: 'compare' }}
                                    className="evidence-page-badge"
                                  >
                                    Page {item.evidenceA.page} ↗
                                  </Link>
                                )}
                              </div>
                              <blockquote className="evidence-quote">
                                "{item.evidenceA.quote}"
                              </blockquote>
                            </div>
                          )}

                          {item.evidenceB && (
                            <div className="evidence-box box-b">
                              <div className="evidence-meta">
                                <span className="evidence-doc-tag tag-b">Doc B</span>
                                {item.evidenceB.page && (
                                  <Link
                                    to={`/documents/${documentB}?page=${item.evidenceB.page}&from=compare`}
                                    state={{ from: 'compare' }}
                                    className="evidence-page-badge"
                                  >
                                    Page {item.evidenceB.page} ↗
                                  </Link>
                                )}
                              </div>
                              <blockquote className="evidence-quote">
                                "{item.evidenceB.quote}"
                              </blockquote>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-section-notice">
                    <span className="notice-icon">ℹ️</span>
                    <span>
                      {relevance === "unrelated"
                        ? "No direct content similarities exist between these two distinct technical topics."
                        : "No identical conceptual similarities were detected across these documents."}
                    </span>
                  </div>
                )}
              </div>

              {/* 3. DIFFERENCES TABLE */}
              <div className="structured-section">
                <div className="section-title-bar">
                  <span className="sec-icon">⚖️</span>
                  <h3>3. Side-by-Side Differences</h3>
                </div>

                {analysis?.differences?.length > 0 ? (
                  <div className="differences-table-wrapper">
                    <table className="differences-table">
                      <thead>
                        <tr>
                          <th className="th-topic">Aspect / Feature</th>
                          <th className="th-doc-a">
                            <span className="doc-label-badge badge-a">A</span> {names.a}
                          </th>
                          <th className="th-doc-b">
                            <span className="doc-label-badge badge-b">B</span> {names.b}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {analysis.differences.map((diffItem, idx) => (
                          <tr key={idx}>
                            <td className="td-topic">
                              <strong>{diffItem.topic}</strong>
                            </td>
                            <td className="td-doc-a">
                              <div className="diff-cell-content">
                                <p>{diffItem.documentA}</p>
                                {diffItem.evidenceA?.quote && (
                                  <div className="cell-evidence">
                                    <span className="cell-quote">"{diffItem.evidenceA.quote}"</span>
                                    {diffItem.evidenceA.page && (
                                      <Link
                                        to={`/documents/${documentA}?page=${diffItem.evidenceA.page}&from=compare`}
                                        state={{ from: 'compare' }}
                                        className="evidence-page-badge small"
                                      >
                                        p. {diffItem.evidenceA.page} ↗
                                      </Link>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="td-doc-b">
                              <div className="diff-cell-content">
                                <p>{diffItem.documentB}</p>
                                {diffItem.evidenceB?.quote && (
                                  <div className="cell-evidence">
                                    <span className="cell-quote">"{diffItem.evidenceB.quote}"</span>
                                    {diffItem.evidenceB.page && (
                                      <Link
                                        to={`/documents/${documentB}?page=${diffItem.evidenceB.page}&from=compare`}
                                        state={{ from: 'compare' }}
                                        className="evidence-page-badge small"
                                      >
                                        p. {diffItem.evidenceB.page} ↗
                                      </Link>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="empty-section-notice">
                    <span className="notice-icon">ℹ️</span>
                    <span>
                      {relevance === "unrelated"
                        ? "Feature-level contrast has been avoided to prevent forced comparisons between unrelated domains."
                        : "No structural differences detected."}
                    </span>
                  </div>
                )}
              </div>

              {/* 4. UNIQUE INFORMATION (Two-Column) */}
              <div className="structured-section">
                <div className="section-title-bar">
                  <span className="sec-icon">💎</span>
                  <h3>4. Information Unique to Each Document</h3>
                </div>

                <div className="unique-grid">
                  <div className="unique-col col-a">
                    <div className="unique-col-header">
                      <span className="doc-label-badge badge-a">A</span>
                      <h4>Only in {names.a}</h4>
                    </div>

                    <div className="unique-items-list">
                      {analysis?.uniqueToA?.length > 0 ? (
                        analysis.uniqueToA.map((item, idx) => (
                          <div key={idx} className="unique-item-card card-a">
                            <p className="unique-point">
                              <span className="unique-dot dot-a">•</span>
                              {item.point}
                            </p>
                            {item.evidence?.quote && (
                              <div className="unique-evidence">
                                <blockquote>"{item.evidence.quote}"</blockquote>
                                {item.evidence.page && (
                                  <Link
                                    to={`/documents/${documentA}?page=${item.evidence.page}&from=compare`}
                                    state={{ from: 'compare' }}
                                    className="evidence-page-badge small"
                                  >
                                    Page {item.evidence.page} ↗
                                  </Link>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      ) : (
                        <p className="empty-subtext">No unique points flagged.</p>
                      )}
                    </div>
                  </div>

                  <div className="unique-col col-b">
                    <div className="unique-col-header">
                      <span className="doc-label-badge badge-b">B</span>
                      <h4>Only in {names.b}</h4>
                    </div>

                    <div className="unique-items-list">
                      {analysis?.uniqueToB?.length > 0 ? (
                        analysis.uniqueToB.map((item, idx) => (
                          <div key={idx} className="unique-item-card card-b">
                            <p className="unique-point">
                              <span className="unique-dot dot-b">•</span>
                              {item.point}
                            </p>
                            {item.evidence?.quote && (
                              <div className="unique-evidence">
                                <blockquote>"{item.evidence.quote}"</blockquote>
                                {item.evidence.page && (
                                  <Link
                                    to={`/documents/${documentB}?page=${item.evidence.page}&from=compare`}
                                    state={{ from: 'compare' }}
                                    className="evidence-page-badge small"
                                  >
                                    Page {item.evidence.page} ↗
                                  </Link>
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      ) : (
                        <p className="empty-subtext">No unique points flagged.</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* 5. CONCLUSION */}
              <div className="structured-section">
                <div className="section-title-bar">
                  <span className="sec-icon">🎯</span>
                  <h3>5. Evidence Synthesis & Conclusion</h3>
                </div>

                <div className="conclusion-card">
                  {analysis?.limitations?.length > 0 && (
                    <div className="limitations-box">
                      <span className="limit-icon">⚠️</span>
                      <div>
                        <strong>Analysis Scope & Limitations:</strong>
                        <ul>
                          {analysis.limitations.map((lim, idx) => (
                            <li key={idx}>{lim}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}

                  <div className="conclusion-body">
                    <h4>Executive Takeaway:</h4>
                    <p>{analysis?.conclusion || "Comparison analysis complete."}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =========================================================
              TAB 2: PARAGRAPH DIFF VIEW
              ========================================================= */}
          {activeTab === "diff" && (
            <div className="compare-result">
              <div className="compare-result-header">
                <div className="header-title-group">
                  <span className="header-icon">↔️</span>
                  <div>
                    <h2>Side-by-Side Paragraph Differences</h2>
                    <span className="header-subtitle">
                      Point-by-point comparative breakdown between {names.a} and {names.b}
                    </span>
                  </div>
                </div>
              </div>

              <div className="compare-result-content fx-compare-diff">
                <DiffView
                  blocks={diff?.blocks || []}
                  stats={diff?.stats}
                  leftLabel={names.a}
                  rightLabel={names.b}
                />
              </div>
            </div>
          )}

          {/* =========================================================
              TAB 3: FULL MARKDOWN REPORT
              ========================================================= */}
          {activeTab === "markdown" && result && (
            <div className="compare-result">
              <div className="compare-result-header">
                <div className="header-title-group">
                  <span className="header-icon">📋</span>
                  <div>
                    <h2>Comprehensive Markdown Report</h2>
                    <span className="header-subtitle">
                      Complete report formatted for export or clipboard
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="compare-copy-btn"
                  onClick={handleCopy}
                  title="Copy analysis markdown"
                >
                  {copied ? "✓ Copied!" : "📋 Copy Analysis"}
                </button>
              </div>

              <div className="compare-result-content compare-markdown-body">
                <ReactMarkdown>{result}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
