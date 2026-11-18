import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import './DocumentPagePoints.css';

// Section definition map with icons and friendly titles
const SECTION_DEFS = [
  { keywords: ['profile', 'contact', 'personal details', 'contact information'], icon: '👤', title: 'Profile & Contact Details' },
  { keywords: ['summary', 'professional summary', 'career objective', 'executive summary', 'objective', 'about me'], icon: '📋', title: 'Professional Summary' },
  { keywords: ['skills', 'technical skills', 'core competencies', 'key skills', 'skills & tools', 'technologies'], icon: '⚡', title: 'Technical Skills' },
  { keywords: ['internship', 'internships', 'internship experience', 'training'], icon: '💼', title: 'Internship Experience' },
  { keywords: ['experience', 'work experience', 'professional experience', 'employment history', 'job history'], icon: '💼', title: 'Work Experience' },
  { keywords: ['education', 'academic background', 'academic qualifications', 'educational qualifications', 'qualifications'], icon: '🎓', title: 'Education & Qualifications' },
  { keywords: ['projects', 'key projects', 'academic projects', 'personal projects', 'project work'], icon: '🚀', title: 'Projects & Works' },
  { keywords: ['certifications', 'certificates', 'licenses', 'courses'], icon: '🎖️', title: 'Certifications & Courses' },
  { keywords: ['publications', 'research papers', 'published papers'], icon: '📑', title: 'Publications & Research' },
  { keywords: ['achievements', 'awards', 'achievements & awards', 'honors'], icon: '🏆', title: 'Achievements & Awards' },
  { keywords: ['declaration'], icon: '📜', title: 'Declaration' },
  { keywords: ['terms and conditions', 'terms & conditions', 'scope of work', 'deliverables', 'responsibilities'], icon: '📌', title: 'Key Terms & Scope' },
  { keywords: ['methodology', 'approach', 'implementation'], icon: '⚙️', title: 'Methodology & Approach' },
  { keywords: ['conclusion', 'recommendations', 'summary of findings'], icon: '💡', title: 'Conclusion & Recommendations' },
];

// Flatten keyword list sorted by length descending so longer keywords match first
const ALL_SECTION_KEYWORDS = SECTION_DEFS.flatMap(def =>
  def.keywords.map(kw => ({ kw, icon: def.icon, title: def.title }))
).sort((a, b) => b.kw.length - a.kw.length);

/**
 * Extracts point-wise cards from raw document page text
 */
export function extractPagePoints(rawText = '') {
  if (!rawText || !rawText.trim()) return [];

  const text = String(rawText).trim();

  // Pattern matching section headers preceded by word boundary
  const keywordPattern = new RegExp(
    `\\b(${ALL_SECTION_KEYWORDS.map(k => k.kw.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|')})\\b(?:\\s*[:\\-–—])?\\s*`,
    'gi'
  );

  const rawMatches = [];
  let m;
  while ((m = keywordPattern.exec(text)) !== null) {
    const matchedLower = m[1].toLowerCase();
    const matchedDef = ALL_SECTION_KEYWORDS.find(k => k.kw.toLowerCase() === matchedLower);
    rawMatches.push({
      keyword: m[1],
      icon: matchedDef?.icon || '📌',
      title: matchedDef?.title || m[1],
      index: m.index,
      length: m[0].length,
    });
  }

  // De-duplicate immediately repeated matches (e.g., "Internship Internship Name")
  const matches = [];
  for (let i = 0; i < rawMatches.length; i++) {
    const curr = rawMatches[i];
    const prev = matches[matches.length - 1];
    if (prev && curr.index - (prev.index + prev.length) < 25) {
      if (curr.keyword.toLowerCase() === prev.keyword.toLowerCase()) {
        continue;
      }
    }
    matches.push(curr);
  }

  const rawPoints = [];

  if (matches.length > 0) {
    // 1. Text before first match (e.g. Header, candidate contact, or page introduction)
    if (matches[0].index > 0) {
      const headerText = text.substring(0, matches[0].index).trim();
      if (headerText.length > 0) {
        const isProfile = /(@|github|linkedin|phone|\d{10})/i.test(headerText);
        rawPoints.push({
          icon: isProfile ? '👤' : '📌',
          title: isProfile ? 'Profile & Contact Details' : 'Overview & Introduction',
          content: headerText,
        });
      }
    }

    // 2. Add each matched section
    for (let i = 0; i < matches.length; i++) {
      const curr = matches[i];
      const next = matches[i + 1];
      const bodyStart = curr.index + curr.length;
      const bodyEnd = next ? next.index : text.length;
      const body = text.substring(bodyStart, bodyEnd).trim();

      rawPoints.push({
        icon: curr.icon,
        title: curr.title,
        content: body,
      });
    }
  } else {
    // Fallback: Check if text has distinct paragraphs or numbered points
    const paragraphs = text.split(/\n{2,}|\r\n\r\n/).map(p => p.trim()).filter(Boolean);
    if (paragraphs.length > 1) {
      paragraphs.forEach((p, idx) => {
        const lines = p.split('\n');
        let title = `Point #${idx + 1}`;
        let content = p;
        if (lines[0].length < 60 && !lines[0].endsWith('.')) {
          title = lines[0].trim();
          content = lines.slice(1).join('\n').trim() || p;
        }
        rawPoints.push({ icon: '📌', title, content });
      });
    } else {
      // Split by sentence groups into points
      const sentences = text.match(/[^.!?]+[.!?]+(?:\s+|$)/g) || [text];
      const chunks = [];
      let temp = '';
      sentences.forEach((s) => {
        temp += (temp ? ' ' : '') + s.trim();
        if (temp.length > 280) {
          chunks.push(temp);
          temp = '';
        }
      });
      if (temp) chunks.push(temp);
      chunks.forEach((c, idx) => {
        rawPoints.push({
          icon: '📌',
          title: `Point #${idx + 1}`,
          content: c.trim(),
        });
      });
    }
  }

  // Parse structured items for each point
  return rawPoints
    .filter(p => p.content && p.content.trim().length > 0)
    .map((p, idx) => {
      const parsedItems = parsePointItems(p.content);
      const wordCount = p.content.split(/\s+/).filter(Boolean).length;
      return {
        id: `point-${idx + 1}`,
        pointNumber: idx + 1,
        icon: p.icon,
        title: p.title,
        content: p.content,
        items: parsedItems,
        wordCount,
      };
    });
}

/**
 * Parses sub-items inside a point (key-values, bullet lines, education lines, or sentences)
 */
function parsePointItems(text) {
  if (!text) return [];

  // Protect URLs from delimiter splits
  const urls = [];
  const safeText = text.replace(/(https?:\/\/[^\s]+)/g, (match) => {
    urls.push(match);
    return `__URL_TOKEN_${urls.length - 1}__`;
  });

  const restoreUrls = (str) =>
    str.replace(/__URL_TOKEN_(\d+)__/g, (_, idx) => urls[Number(idx)] || '');

  // 1. If explicit newlines exist
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) {
    return lines.map((line) => {
      const kv = line.match(/^([^:]+):\s*(.+)$/);
      if (kv && kv[1].length < 35) {
        return { type: 'kv', label: kv[1].trim(), value: kv[2].trim() };
      }
      return { type: 'bullet', text: line };
    });
  }

  // 2. Check for key-value pairs (e.g. "Core Technologies: Java. Web Technologies: HTML, CSS...")
  const kvRegex = /([A-Za-z0-9\s/&()\-–]{2,35}):\s*([^:]+?)(?=(?:[A-Za-z0-9\s/&()\-–]{2,35}:|$))/g;
  const kvMatches = [];
  let match;
  while ((match = kvRegex.exec(safeText)) !== null) {
    const label = match[1].trim();
    let value = restoreUrls(match[2].trim().replace(/\.\s*$/, ''));
    if (label && value) {
      kvMatches.push({ type: 'kv', label, value });
    }
  }

  if (kvMatches.length >= 2) {
    return kvMatches;
  }

  // 3. Education / degree patterns
  if (/(\d{1,2}(?:\.\d{1,2})?%|Bachelor|Engineering|College|School|Certificate|University)/i.test(safeText)) {
    const eduSplits = safeText
      .split(/(?=(?:Sant Gadge|\d{1,2}(?:\.\d{1,2})?%|Bachelor|Master|Higher Secondary|Secondary School))/gi)
      .map(s => restoreUrls(s.trim()))
      .filter(s => s.length > 8);
    if (eduSplits.length >= 2) {
      return eduSplits.map(txt => ({ type: 'bullet', text: txt }));
    }
  }

  // 4. Clean sentence splits (ignoring initials like "D. M." or decimal numbers)
  const sentenceRegex = /(?<!\b[A-Za-z]|\b\d)\.\s+(?=[A-Z0-9])/g;
  const sentences = safeText
    .split(sentenceRegex)
    .map(s => restoreUrls(s.trim()))
    .filter(Boolean);

  if (sentences.length > 1) {
    return sentences.map(s => ({ type: 'bullet', text: s }));
  }

  return [{ type: 'paragraph', text: restoreUrls(safeText) }];
}

/**
 * Render text with clickable URLs, email mailto, and phone tel links
 */
function FormattedInlineText({ text }) {
  if (!text) return null;

  // Tokenize URLs, emails, and phone numbers
  const tokens = [];
  const regex = /(https?:\/\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b)/g;

  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', val: text.substring(lastIndex, match.index) });
    }

    const val = match[0];
    if (val.startsWith('http://') || val.startsWith('https://')) {
      tokens.push({ type: 'url', val });
    } else if (val.includes('@')) {
      tokens.push({ type: 'email', val });
    } else {
      tokens.push({ type: 'phone', val });
    }

    lastIndex = match.index + val.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', val: text.substring(lastIndex) });
  }

  if (tokens.length === 0) return <span>{text}</span>;

  return (
    <>
      {tokens.map((token, idx) => {
        if (token.type === 'url') {
          return (
            <a
              key={idx}
              href={token.val}
              target="_blank"
              rel="noopener noreferrer"
              className="doc-point-link"
              title={`Open ${token.val}`}
            >
              {token.val}
              <span className="doc-link-arrow">↗</span>
            </a>
          );
        }
        if (token.type === 'email') {
          return (
            <a
              key={idx}
              href={`mailto:${token.val}`}
              className="doc-point-link doc-point-link--email"
              title={`Send email to ${token.val}`}
            >
              ✉️ {token.val}
            </a>
          );
        }
        if (token.type === 'phone') {
          return (
            <a
              key={idx}
              href={`tel:${token.val.replace(/[^0-9+]/g, '')}`}
              className="doc-point-link doc-point-link--phone"
              title={`Call ${token.val}`}
            >
              📞 {token.val}
            </a>
          );
        }
        return <span key={idx}>{token.val}</span>;
      })}
    </>
  );
}

/**
 * Main Point-Wise Document Page Component
 */
export default function DocumentPagePoints({
  rawText,
  pageNumber = 1,
  documentId,
  activeChatId,
}) {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState('points'); // 'points' | 'document' | 'raw'
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [copiedAll, setCopiedAll] = useState(false);

  // Extract structured points
  const points = useMemo(() => {
    return extractPagePoints(rawText);
  }, [rawText]);

  // Filtered points based on search query
  const filteredPoints = useMemo(() => {
    if (!searchQuery.trim()) return points;
    const q = searchQuery.toLowerCase();
    return points.filter((p) => {
      if (p.title.toLowerCase().includes(q)) return true;
      if (p.content.toLowerCase().includes(q)) return true;
      return false;
    });
  }, [points, searchQuery]);

  // Copy single point to clipboard
  const handleCopyPoint = (point) => {
    const textToCopy = `[Point #${point.pointNumber}: ${point.title}]\n${point.content}`;
    navigator.clipboard?.writeText(textToCopy);
    setCopiedId(point.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Copy all points to clipboard
  const handleCopyAll = () => {
    const fullText = points
      .map((p) => `### Point #${p.pointNumber}: ${p.title}\n${p.content}\n`)
      .join('\n');
    navigator.clipboard?.writeText(fullText);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  // Ask AI about this point
  const handleAskPoint = (point) => {
    const targetChat = activeChatId ? `/chat/${activeChatId}` : '/chat';
    navigate(targetChat, {
      state: {
        selectedDocId: documentId,
        page: pageNumber,
        prompt: `Regarding Point #${point.pointNumber} (${point.title}) on Page ${pageNumber}: please explain or elaborate.`,
      },
    });
  };

  return (
    <div className="doc-points-wrapper">
      {/* ---------- Controls & Toolbar ---------- */}
      <div className="doc-points-toolbar">
        <div className="doc-points-toolbar__left">
          <div className="doc-points-stat-badge">
            <span className="doc-points-stat-icon">📑</span>
            <strong>{points.length}</strong>
            <span>Point{points.length !== 1 ? 's' : ''} on Page {pageNumber}</span>
          </div>

          <div className="doc-points-search-box">
            <span className="doc-points-search-icon">🔍</span>
            <input
              type="text"
              placeholder="Search points, topics, or keywords..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="doc-points-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                className="doc-points-search-clear"
                onClick={() => setSearchQuery('')}
                title="Clear search"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div className="doc-points-toolbar__right">
          <div className="doc-points-views">
            <button
              type="button"
              className={`doc-view-btn ${viewMode === 'points' ? 'active' : ''}`}
              onClick={() => setViewMode('points')}
              title="Point-by-point structured cards"
            >
              📋 Point-Wise View
            </button>
            <button
              type="button"
              className={`doc-view-btn ${viewMode === 'document' ? 'active' : ''}`}
              onClick={() => setViewMode('document')}
              title="Formatted clean document text"
            >
              📄 Clean Text
            </button>
            <button
              type="button"
              className={`doc-view-btn ${viewMode === 'raw' ? 'active' : ''}`}
              onClick={() => setViewMode('raw')}
              title="Raw extracted text"
            >
              🔤 Raw Text
            </button>
          </div>

          <button
            type="button"
            className="doc-copy-all-btn"
            onClick={handleCopyAll}
            title="Copy all points to clipboard"
          >
            {copiedAll ? '✓ Copied All' : '📋 Copy All'}
          </button>
        </div>
      </div>

      {/* ---------- TAB 1: POINT-WISE CARDS VIEW ---------- */}
      {viewMode === 'points' && (
        <div className="doc-points-list">
          {filteredPoints.length === 0 ? (
            <div className="doc-points-empty">
              <span>🔍</span>
              <p>No points matched "{searchQuery}"</p>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setSearchQuery('')}
              >
                Clear Search
              </button>
            </div>
          ) : (
            filteredPoints.map((point) => (
              <article key={point.id} className="doc-point-card">
                {/* Point Card Header */}
                <header className="doc-point-card__header">
                  <div className="doc-point-card__title-box">
                    <span className="doc-point-number-badge">
                      Point #{String(point.pointNumber).padStart(2, '0')}
                    </span>
                    <span className="doc-point-icon">{point.icon}</span>
                    <h3 className="doc-point-title">{point.title}</h3>
                  </div>

                  <div className="doc-point-card__meta">
                    <span className="doc-point-count-pill">
                      {point.items.length} {point.items.length === 1 ? 'item' : 'items'} · {point.wordCount} words
                    </span>

                    <button
                      type="button"
                      className="doc-point-action-btn"
                      onClick={() => handleCopyPoint(point)}
                      title="Copy this point to clipboard"
                    >
                      {copiedId === point.id ? '✓ Copied' : '📋 Copy'}
                    </button>

                    <button
                      type="button"
                      className="doc-point-action-btn doc-point-action-btn--ai"
                      onClick={() => handleAskPoint(point)}
                      title="Ask AI questions about this point"
                    >
                      💬 Ask AI
                    </button>
                  </div>
                </header>

                {/* Point Card Body */}
                <div className="doc-point-card__body">
                  {point.items.length > 1 ? (
                    <div className="doc-point-items-grid">
                      {point.items.map((item, idx) => (
                        <div key={idx} className="doc-point-item-row">
                          {item.type === 'kv' ? (
                            <div className="doc-point-kv">
                              <span className="doc-point-kv__label">
                                {item.label}:
                              </span>
                              <span className="doc-point-kv__value">
                                <FormattedInlineText text={item.value} />
                              </span>
                            </div>
                          ) : (
                            <div className="doc-point-bullet">
                              <span className="doc-point-bullet-dot">•</span>
                              <div className="doc-point-bullet-text">
                                <FormattedInlineText text={item.text} />
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="doc-point-single-text">
                      <FormattedInlineText text={point.content} />
                    </div>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* ---------- TAB 2: CLEAN STRUCTURED DOCUMENT VIEW ---------- */}
      {viewMode === 'document' && (
        <div className="doc-clean-view">
          {points.map((point) => (
            <section key={point.id} className="doc-clean-section">
              <div className="doc-clean-heading">
                <span className="doc-clean-badge">#{point.pointNumber}</span>
                <span className="doc-clean-icon">{point.icon}</span>
                <h4>{point.title}</h4>
              </div>
              <div className="doc-clean-body">
                {point.items.map((item, idx) => (
                  <div key={idx} className="doc-clean-line">
                    {item.type === 'kv' ? (
                      <div>
                        <strong>{item.label}:</strong>{' '}
                        <FormattedInlineText text={item.value} />
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <span>•</span>
                        <div><FormattedInlineText text={item.text || point.content} /></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* ---------- TAB 3: RAW EXTRACTED TEXT VIEW ---------- */}
      {viewMode === 'raw' && (
        <div className="doc-raw-view">
          <div className="doc-raw-header">
            <span>Raw text extracted by OCR / PDF parser ({rawText.length} characters)</span>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                navigator.clipboard?.writeText(rawText);
                setCopiedAll(true);
                setTimeout(() => setCopiedAll(false), 2000);
              }}
            >
              {copiedAll ? '✓ Copied' : '📋 Copy Raw Text'}
            </button>
          </div>
          <pre className="doc-raw-pre">{rawText}</pre>
        </div>
      )}
    </div>
  );
}

