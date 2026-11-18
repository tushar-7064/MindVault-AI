import { useMemo, useState } from "react";
import "./DiffView.css";

// Extract clean words from text
function tokenizeWords(str) {
  if (!str) return [];
  try {
    const m = String(str).toLowerCase().match(/[\p{L}\p{N}]+/gu);
    return m || [];
  } catch {
    return String(str).toLowerCase().match(/\S+/g) || [];
  }
}

// Calculate lexical similarity between two texts
function calculateSimilarity(strA, strB) {
  if (!strA || !strB) return 0;
  const normA = String(strA).replace(/\s+/g, " ").trim();
  const normB = String(strB).replace(/\s+/g, " ").trim();
  if (normA === normB) return 1.0;

  const wA = tokenizeWords(normA);
  const wB = tokenizeWords(normB);
  if (!wA.length || !wB.length) return 0;

  const sA = new Set(wA);
  const sB = new Set(wB);
  let inter = 0;
  for (const w of sA) {
    if (sB.has(w)) inter++;
  }
  return (2 * inter) / (sA.size + sB.size);
}

// Count words accurately
function countWords(str) {
  if (!str) return 0;
  return tokenizeWords(str).length;
}

// Extract a clean point title from paragraph text
function extractPointTitle(textA, textB, fallbackIndex) {
  const sample = String(textB || textA || "").trim();
  if (!sample) return `Point ${fallbackIndex}`;

  // Check for Markdown headings: # Heading
  const headingMatch = sample.match(/^#{1,6}\s+([^\n\r]+)/);
  if (headingMatch && headingMatch[1].trim()) {
    return headingMatch[1].replace(/[*_~`]/g, "").trim();
  }

  // Check for bullet / numbered item header: 1. Title: or - Title:
  const listMatch = sample.match(/^(?:[-*•]|\d+\.)\s+(?:(?:\*\*([^*]+)\*\*)|(?:__([^_]+)__)|([^:\n]{3,60}:))/i);
  if (listMatch) {
    const title = listMatch[1] || listMatch[2] || listMatch[3];
    if (title && title.trim()) {
      return title.replace(/[:*_~`]/g, "").trim();
    }
  }

  // Check for bold title at start: **Title**
  const boldMatch = sample.match(/^\*\*([^*]+)\*\*/);
  if (boldMatch && boldMatch[1].trim()) {
    return boldMatch[1].trim();
  }

  // Extract first sentence or first 8-10 words
  const firstSentence = sample.split(/(?<=[.!?])\s+|\n/)[0] || sample;
  const cleanSentence = firstSentence
    .replace(/^[-*•\d.)\s]+/, "")
    .replace(/[*_~`#]/g, "")
    .trim();

  if (cleanSentence.length > 0 && cleanSentence.length <= 65) {
    return cleanSentence;
  }

  const words = cleanSentence.split(/\s+/).slice(0, 8).join(" ");
  if (words) {
    return `${words}...`;
  }

  return `Point ${fallbackIndex}`;
}

// Break paragraph into readable point lines or bullet items
function extractSubPoints(text) {
  if (!text) return [];
  const clean = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!clean) return [];

  // If text already has newline breaks or bullet points
  const lines = clean
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    return lines.map((l) => l.replace(/^[-*•]\s+/, ""));
  }

  // If it's a long paragraph with multiple sentences (>= 180 chars and multiple sentences)
  if (clean.length > 180) {
    const sentences = clean
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 5);

    if (sentences.length >= 2) {
      return sentences;
    }
  }

  return [clean];
}

// Clean inline diff renderer (no red / no green highlights)
export function InlineDiff({ segments = [] }) {
  if (!Array.isArray(segments) || segments.length === 0) return null;

  return (
    <span className="pv-inline-diff">
      {segments.map((segment, index) => (
        <span key={index}>{segment.text}</span>
      ))}
    </span>
  );
}

export default function DiffView({
  blocks = [],
  stats,
  leftLabel = "Document A",
  rightLabel = "Document B",
}) {
  const [filter, setFilter] = useState("all"); // 'all' | 'modified' | 'added' | 'removed' | 'equal'
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("cards"); // 'cards' | 'table'
  const [showUnchanged, setShowUnchanged] = useState(false);

  // Normalize and logically correct blocks
  const normalizedPoints = useMemo(() => {
    const rawBlocks = Array.isArray(blocks) ? blocks : [];
    const pointsList = [];

    rawBlocks.forEach((block) => {
      // Safeguard: verify modified blocks actually share similarity
      if (block.type === "modified") {
        const sim =
          typeof block.similarity === "number"
            ? block.similarity
            : calculateSimilarity(block.a, block.b);

        // If similarity is below 0.18, unpair them into removed and added
        if (sim < 0.18) {
          if (block.a) {
            pointsList.push({
              type: "removed",
              a: block.a,
              b: null,
            });
          }
          if (block.b) {
            pointsList.push({
              type: "added",
              a: null,
              b: block.b,
            });
          }
          return;
        }
      }

      pointsList.push(block);
    });

    // Transform blocks into rich, structured Point objects
    return pointsList.map((block, idx) => {
      const pointNum = idx + 1;
      const type = block.type || "equal";
      const title = extractPointTitle(block.a, block.b, pointNum);
      const subPointsA = extractSubPoints(block.a);
      const subPointsB = extractSubPoints(block.b);
      const wordsA = countWords(block.a);
      const wordsB = countWords(block.b);

      return {
        id: `point-${pointNum}`,
        pointNumber: pointNum,
        type,
        title,
        textA: block.a || "",
        textB: block.b || "",
        segments: Array.isArray(block.segments) ? block.segments : [],
        similarity: block.similarity ?? (type === "equal" ? 1.0 : null),
        subPointsA,
        subPointsB,
        wordsA,
        wordsB,
      };
    });
  }, [blocks]);

  // Point counts
  const summary = useMemo(() => {
    const counts = {
      total: normalizedPoints.length,
      modified: 0,
      added: 0,
      removed: 0,
      unchanged: 0,
    };

    normalizedPoints.forEach((p) => {
      if (p.type === "modified") counts.modified++;
      else if (p.type === "added" || p.type === "add") counts.added++;
      else if (p.type === "removed" || p.type === "del") counts.removed++;
      else counts.unchanged++;
    });

    return counts;
  }, [normalizedPoints]);

  // Filter and search points
  const filteredPoints = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return normalizedPoints.filter((point) => {
      // 1. Unchanged visibility toggle
      if (point.type === "equal" && filter !== "equal" && !showUnchanged) {
        return false;
      }

      // 2. Type filter
      if (filter === "modified" && point.type !== "modified") return false;
      if (filter === "added" && point.type !== "added" && point.type !== "add") return false;
      if (filter === "removed" && point.type !== "removed" && point.type !== "del") return false;
      if (filter === "equal" && point.type !== "equal") return false;

      // 3. Search query
      if (q) {
        const inTitle = point.title.toLowerCase().includes(q);
        const inA = point.textA.toLowerCase().includes(q);
        const inB = point.textB.toLowerCase().includes(q);
        if (!inTitle && !inA && !inB) return false;
      }

      return true;
    });
  }, [normalizedPoints, filter, showUnchanged, searchQuery]);

  return (
    <div className="pv-diff">
      {/* 1. Point-wise Stats & Metric Bar */}
      <div className="pv-stats-bar">
        <div className="pv-metric-chips">
          <button
            type="button"
            className={`pv-chip pv-chip--all ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            <span className="pv-chip-label">All Points</span>
            <span className="pv-chip-count">{summary.total}</span>
          </button>

          <button
            type="button"
            className={`pv-chip pv-chip--mod ${filter === "modified" ? "active" : ""}`}
            onClick={() => setFilter("modified")}
          >
            <span className="pv-chip-dot dot-mod">●</span>
            <span className="pv-chip-label">Modified</span>
            <span className="pv-chip-count">{summary.modified}</span>
          </button>

          <button
            type="button"
            className={`pv-chip pv-chip--add ${filter === "added" ? "active" : ""}`}
            onClick={() => setFilter("added")}
          >
            <span className="pv-chip-dot dot-add">●</span>
            <span className="pv-chip-label">Added in {rightLabel}</span>
            <span className="pv-chip-count">+{summary.added}</span>
          </button>

          <button
            type="button"
            className={`pv-chip pv-chip--del ${filter === "removed" ? "active" : ""}`}
            onClick={() => setFilter("removed")}
          >
            <span className="pv-chip-dot dot-del">●</span>
            <span className="pv-chip-label">Only in {leftLabel}</span>
            <span className="pv-chip-count">−{summary.removed}</span>
          </button>

          <button
            type="button"
            className={`pv-chip pv-chip--equal ${filter === "equal" ? "active" : ""}`}
            onClick={() => setFilter("equal")}
          >
            <span className="pv-chip-dot dot-equal">●</span>
            <span className="pv-chip-label">Identical</span>
            <span className="pv-chip-count">{summary.unchanged}</span>
          </button>
        </div>

        {/* View mode toggle & show unchanged checkbox */}
        <div className="pv-toolbar-actions">
          {/* <label className="pv-toggle-label" title="Toggle identical paragraphs">
            <input
              type="checkbox"
              checked={showUnchanged || filter === "equal"}
              onChange={(e) => setShowUnchanged(e.target.checked)}
              disabled={filter === "equal"}
            />
            <span>Show Identical Points</span>
          </label> */}

          <div className="pv-view-switcher">
            <button
              type="button"
              className={`pv-mode-btn ${viewMode === "cards" ? "active" : ""}`}
              onClick={() => setViewMode("cards")}
              title="Card View"
            >
              🗂️ Cards
            </button>
            <button
              type="button"
              className={`pv-mode-btn ${viewMode === "table" ? "active" : ""}`}
              onClick={() => setViewMode("table")}
              title="Table View"
            >
              📋 Table
            </button>
          </div>
        </div>
      </div>

      {/* 2. Search & Filter Bar */}
      <div className="pv-search-bar">
        <div className="pv-search-input-wrap">
          <span className="pv-search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search point topics, keywords, or text..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="pv-search-clear"
              onClick={() => setSearchQuery("")}
            >
              ✕
            </button>
          )}
        </div>

        <div className="pv-showing-count">
          Showing <strong>{filteredPoints.length}</strong> of{" "}
          <strong>{summary.total}</strong> comparison points
        </div>
      </div>

      {/* 3. Empty State */}
      {filteredPoints.length === 0 && (
        <div className="pv-empty-box">
          <span className="pv-empty-box-icon">⚖️</span>
          <h3>No points match your current filter</h3>
          <p>
            {searchQuery
              ? `No points matching "${searchQuery}". Try clearing your search keyword.`
              : "No difference points found for the selected category."}
          </p>
          {(searchQuery || filter !== "all" || !showUnchanged) && (
            <button
              type="button"
              className="pv-reset-btn"
              onClick={() => {
                setFilter("all");
                setSearchQuery("");
                setShowUnchanged(true);
              }}
            >
              Reset Filters & Show All
            </button>
          )}
        </div>
      )}

      {/* 4. POINT CARDS VIEW */}
      {viewMode === "cards" && filteredPoints.length > 0 && (
        <div className="pv-cards-list">
          {filteredPoints.map((point) => {
            const isModified = point.type === "modified";
            const isAdded = point.type === "added" || point.type === "add";
            const isRemoved = point.type === "removed" || point.type === "del";
            const isEqual = point.type === "equal";

            return (
              <div
                key={point.id}
                className={`pv-point-card pv-point-card--${point.type}`}
              >
                {/* Point Header Bar */}
                <div className="pv-card-header">
                  <div className="pv-card-header-left">
                    <span className="pv-point-num-badge">
                      Point #{String(point.pointNumber).padStart(2, "0")}
                    </span>

                    {isModified && (
                      <span className="pv-status-badge badge-mod">
                        <span className="status-dot">●</span> Content Modified
                      </span>
                    )}
                    {isAdded && (
                      <span className="pv-status-badge badge-add">
                        <span className="status-dot">●</span> Added in {rightLabel}
                      </span>
                    )}
                    {isRemoved && (
                      <span className="pv-status-badge badge-del">
                        <span className="status-dot">●</span> Only in {leftLabel}
                      </span>
                    )}
                    {isEqual && (
                      <span className="pv-status-badge badge-equal">
                        <span className="status-dot">●</span> Identical Point
                      </span>
                    )}

                    <h4 className="pv-point-title">{point.title}</h4>
                  </div>

                  <div className="pv-card-header-right">
                    {isModified && (
                      <span className="pv-word-metric">
                        {point.wordsA} words ➔ {point.wordsB} words
                      </span>
                    )}
                    {isAdded && (
                      <span className="pv-word-metric">
                        +{point.wordsB} words
                      </span>
                    )}
                    {isRemoved && (
                      <span className="pv-word-metric">
                        {point.wordsA} words
                      </span>
                    )}
                    {isEqual && (
                      <span className="pv-word-metric">
                        {point.wordsA} words (Match)
                      </span>
                    )}
                  </div>
                </div>

                {/* Side-by-Side Point Columns */}
                <div className="pv-card-body">
                  {/* Left Column: Document A */}
                  <div className="pv-column pv-column--left">
                    <div className="pv-column-header">
                      <span className="pv-doc-tag tag-a">A</span>
                      <span className="pv-doc-name">{leftLabel}</span>
                      <span className="pv-doc-role">Baseline</span>
                    </div>

                    <div className="pv-column-content">
                      {isAdded ? (
                        <div className="pv-absent-block">
                          <span className="pv-absent-icon">∅</span>
                          <span>Point not present in original {leftLabel}</span>
                        </div>
                      ) : point.subPointsA.length > 1 ? (
                        <ul className="pv-subpoints-list">
                          {point.subPointsA.map((sub, sIdx) => (
                            <li key={sIdx} className="pv-subpoint-item">
                              <span className="pv-subpoint-bullet">›</span>
                              <span>{sub}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="pv-point-text">{point.textA}</p>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Document B */}
                  <div className="pv-column pv-column--right">
                    <div className="pv-column-header">
                      <span className="pv-doc-tag tag-b">B</span>
                      <span className="pv-doc-name">{rightLabel}</span>
                      <span className="pv-doc-role">Comparison</span>
                    </div>

                    <div className="pv-column-content">
                      {isRemoved ? (
                        <div className="pv-absent-block">
                          <span className="pv-absent-icon">∅</span>
                          <span>Point not present in {rightLabel}</span>
                        </div>
                      ) : point.subPointsB.length > 1 ? (
                        <ul className="pv-subpoints-list">
                          {point.subPointsB.map((sub, sIdx) => (
                            <li key={sIdx} className="pv-subpoint-item">
                              <span className="pv-subpoint-bullet">›</span>
                              <span>{sub}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="pv-point-text">{point.textB}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. POINT TABLE VIEW */}
      {viewMode === "table" && filteredPoints.length > 0 && (
        <div className="pv-table-wrap">
          <table className="pv-table">
            <thead>
              <tr>
                <th className="pv-th-idx">#</th>
                <th className="pv-th-status">Status</th>
                <th className="pv-th-topic">Point Subject</th>
                <th className="pv-th-doc">
                  <span className="pv-doc-tag tag-a">A</span> {leftLabel}
                </th>
                <th className="pv-th-doc">
                  <span className="pv-doc-tag tag-b">B</span> {rightLabel}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredPoints.map((point) => (
                <tr key={point.id} className={`pv-tr--${point.type}`}>
                  <td className="pv-td-idx">
                    <span className="pv-table-num">
                      #{String(point.pointNumber).padStart(2, "0")}
                    </span>
                  </td>

                  <td className="pv-td-status">
                    <span className={`pv-status-badge badge-${point.type}`}>
                      {point.type === "modified" && "Modified"}
                      {point.type === "added" && "Added"}
                      {point.type === "removed" && "Only in A"}
                      {point.type === "equal" && "Identical"}
                    </span>
                  </td>

                  <td className="pv-td-topic">
                    <strong>{point.title}</strong>
                  </td>

                  <td className="pv-td-doc-a">
                    {point.type === "added" ? (
                      <span className="pv-table-absent">— Absent in A —</span>
                    ) : (
                      point.textA
                    )}
                  </td>

                  <td className="pv-td-doc-b">
                    {point.type === "removed" ? (
                      <span className="pv-table-absent">— Absent in B —</span>
                    ) : (
                      point.textB
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
