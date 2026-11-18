
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { searchDocuments } from "../services/chatService";
import {
  getCategories,
  listUserTags,
} from "../services/featureService";

import Loader from "../components/Loader";
import ErrorBanner from "../components/ErrorBanner";

import "./Search.css";

const FILE_TYPES = ["pdf", "docx", "txt", "png", "jpg"];

export default function Search() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState([]);
  const [tagMode, setTagMode] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("relevance");

  const [categories, setCategories] = useState([]);
  const [allTags, setAllTags] = useState([]);

  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Load categories and available tags
  useEffect(() => {
    let active = true;

    async function loadFilters() {
      try {
        const [categoryData, tagData] = await Promise.all([
          getCategories(),
          listUserTags(),
        ]);

        if (!active) return;

        setCategories(
          Array.isArray(categoryData) ? categoryData : []
        );

        setAllTags(
          Array.isArray(tagData)
            ? tagData.map((item) => item.tag).filter(Boolean)
            : []
        );
      } catch (err) {
        console.error("Failed to load search filters:", err);
      }
    }

    loadFilters();

    return () => {
      active = false;
    };
  }, []);

  // Check whether any filters are selected
  const filtersActive = Boolean(
    type || category || tags.length || dateFrom || dateTo
  );

  // Toggle a tag on or off
  function toggleTag(tag) {
    setTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : [...current, tag]
    );
  }

  // Reset filters
  function resetFilters() {
    setType("");
    setCategory("");
    setTags([]);
    setTagMode("all");
    setDateFrom("");
    setDateTo("");
    setSort("relevance");
    setError("");
  }

  // Submit search
  async function handleSearch(event) {
    event.preventDefault();

    if (loading) return;

    if (!query.trim() && !filtersActive) {
      setError("Enter a search term or choose at least one filter.");
      setResults(null);
      return;
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError("The start date cannot be later than the end date.");
      setResults(null);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await searchDocuments({
        query: query.trim(),
        type: type || undefined,
        category: category || undefined,
        tags: tags.length ? tags : undefined,
        tagMode,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sort:
          !query.trim() && sort === "relevance"
            ? "newest"
            : sort,
      });

      setResults(
        Array.isArray(response)
          ? response
          : Array.isArray(response?.results)
            ? response.results
            : []
      );
    } catch (err) {
      console.error("Document search error:", err);

      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Search failed. Please try again."
      );

      setResults(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="search-page">
      {/* Page heading */}
      <header className="page-header">
        <div>
          <div className="search-eyebrow">
            MINDVAULT WORKSPACE
          </div>

          <h1>Search Your Knowledge Base</h1>

          <p className="search-subtitle">
            Find information across your documents, categories, and tags.
          </p>
        </div>

        <div className="search-header-icon" aria-hidden="true">
          ⌕
        </div>
      </header>

      {/* Search input */}
      <form className="search-form" onSubmit={handleSearch}>
        <span className="search-form__icon" aria-hidden="true">
          ⌕
        </span>

        <input
          type="text"
          placeholder="Search by meaning, document name or tag..."
          aria-label="Search your documents"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        {query && (
          <button
            type="button"
            className="search-clear-query"
            onClick={() => setQuery("")}
            aria-label="Clear search text"
          >
            ×
          </button>
        )}

        <button
          type="submit"
          className="btn btn--primary"
          disabled={loading}
        >
          {loading ? "Searching..." : "Search"}
          <span aria-hidden="true">↗</span>
        </button>
      </form>

      {/* Filter panel */}
      <section className="search-filter-panel">
        <div className="search-section-heading">
          <div>
            <h2>Refine your search</h2>
            <p>Filter documents to find the most relevant information.</p>
          </div>

          {filtersActive && (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={resetFilters}
            >
              <span aria-hidden="true">↺</span>
              Clear filters
            </button>
          )}
        </div>

        <div className="fx-filters">
          <label className="search-filter-field">
            <span>File type</span>

            <select
              value={type}
              onChange={(event) => setType(event.target.value)}
              aria-label="File type"
            >
              <option value="">Any type</option>

              {FILE_TYPES.map((fileType) => (
                <option key={fileType} value={fileType}>
                  {fileType.toUpperCase()}
                </option>
              ))}
            </select>
          </label>

          <label className="search-filter-field">
            <span>Category</span>

            <select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Category"
            >
              <option value="">Any category</option>

              {categories.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="fx-filters__date">
            <span>From date</span>

            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setDateFrom(event.target.value)}
              aria-label="Start date"
            />
          </label>

          <label className="fx-filters__date">
            <span>To date</span>

            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              aria-label="End date"
            />
          </label>

          <label className="search-filter-field">
            <span>Sort by</span>

            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              aria-label="Sort results"
            >
              <option value="relevance">Most relevant</option>
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
        </div>

        {/* Tag filters */}
        {allTags.length > 0 && (
          <div className="search-tags-section">
            <div className="search-tags-heading">
              <div>
                <h3>Search by tags</h3>
                <p>Select one or more tags to narrow your results.</p>
              </div>

              {tags.length > 1 && (
                <label className="search-tag-mode">
                  <span>Match</span>

                  <select
                    value={tagMode}
                    onChange={(event) => setTagMode(event.target.value)}
                    aria-label="Tag match mode"
                  >
                    <option value="all">All tags</option>
                    <option value="any">Any tag</option>
                  </select>
                </label>
              )}
            </div>

            <div className="fx-filters fx-filters--tags">
              {allTags.map((tag) => {
                const selected = tags.includes(tag);

                return (
                  <button
                    type="button"
                    key={tag}
                    className={`fx-chip fx-chip--tag fx-chip--button ${selected ? "fx-chip--on" : ""
                      }`}
                    onClick={() => toggleTag(tag)}
                    aria-pressed={selected}
                  >
                    {selected && (
                      <span aria-hidden="true">✓ </span>
                    )}
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active filter summary */}
        {filtersActive && (
          <div className="search-active-filters">
            <span className="search-active-filters__label">
              Active filters
            </span>

            {type && (
              <span className="fx-chip">
                Type: {type.toUpperCase()}
              </span>
            )}

            {category && (
              <span className="fx-chip">
                Category: {category}
              </span>
            )}

            {tags.map((tag) => (
              <button
                type="button"
                key={tag}
                className="fx-chip fx-chip--tag fx-chip--button"
                onClick={() => toggleTag(tag)}
                aria-label={`Remove tag filter ${tag}`}
              >
                {tag} ×
              </button>
            ))}

            {dateFrom && (
              <span className="fx-chip">
                From: {dateFrom}
              </span>
            )}

            {dateTo && (
              <span className="fx-chip">
                To: {dateTo}
              </span>
            )}
          </div>
        )}
      </section>

      {/* Error messages */}
      <ErrorBanner message={error} />

      {/* Loading state */}
      {loading && (
        <div className="search-loading-panel">
          <Loader label="Searching your documents..." />
        </div>
      )}

      {/* Search results */}
      {!loading && results !== null && (
        <section className="search-results-section">
          <div className="search-results-heading">
            <div>
              <div className="search-eyebrow">
                SEARCH RESULTS
              </div>

              <h2>
                {results.length === 0
                  ? "No matching documents"
                  : "Your results"}
              </h2>

              <p>
                {results.length === 0
                  ? "Try another search term or adjust your filters."
                  : `${results.length} ${results.length === 1
                    ? "result"
                    : "results"
                  } found in your knowledge base.`}
              </p>
            </div>

            <span className="search-results-count">
              {results.length}{" "}
              {results.length === 1 ? "result" : "results"}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="search-no-results">
              <div
                className="search-no-results__icon"
                aria-hidden="true"
              >
                ⌕
              </div>

              <h3>We couldn't find a match</h3>

              <p>
                Try different keywords, remove a filter, or select
                a different category to explore your documents.
              </p>

              {filtersActive && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={resetFilters}
                >
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            <div className="search-results">
              {results.map((result, index) => (
                <article
                  key={result.id || result.documentId || index}
                  className="search-result"
                >
                  <div className="search-result__top">
                    <div className="search-result__file-icon">
                      {result.fileType?.toLowerCase() === "pdf"
                        ? "PDF"
                        : result.fileType?.toLowerCase() === "docx"
                          ? "DOC"
                          : result.fileType?.toLowerCase() === "txt"
                            ? "TXT"
                            : result.fileType?.toLowerCase() === "png" ||
                              result.fileType?.toLowerCase() === "jpg"
                              ? "IMG"
                              : "FILE"}
                    </div>

                    <div className="search-result__main">
                      <div className="search-result__header">
                        <Link
                          to={`/documents/${result.documentId}?${new URLSearchParams({
                            ...(result.page ? { page: result.page } : {}),
                            from: "search",
                          }).toString()}`}
                          state={{ from: "search" }}
                        >
                          {result.fileName || "Untitled document"}
                        </Link>

                        {result.similarity != null && (
                          <span className="badge badge--gray">
                            {Math.round(result.similarity * 100)}% match
                          </span>
                        )}
                      </div>

                      <div className="fx-chips fx-small">
                        {result.fileType && (
                          <span className="fx-chip">
                            {result.fileType.toUpperCase()}
                          </span>
                        )}

                        {result.category && (
                          <span className="fx-chip">
                            {result.category}
                          </span>
                        )}

                        {(result.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className="fx-chip fx-chip--tag"
                          >
                            {tag}
                          </span>
                        ))}

                        {result.page && (
                          <span className="fx-chip">
                            Page {result.page}
                          </span>
                        )}

                        {result.matchType === "name" && (
                          <span className="fx-chip">
                            Name match
                          </span>
                        )}

                        {result.matchType === "tag" && (
                          <span className="fx-chip">
                            Tag match
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {result.chunkText && (
                    <div className="search-result__excerpt">
                      <span className="search-result__excerpt-label">
                        MATCHING CONTENT
                      </span>

                      <p>
                        {result.chunkText.slice(0, 300)}
                        {result.chunkText.length > 300 ? "..." : ""}
                      </p>
                    </div>
                  )}

                  <div className="search-result__footer">
                    <span>
                      <span aria-hidden="true">✦ </span>
                      Retrieved from your knowledge base
                    </span>

                    <Link
                      className="search-result__open"
                      to={`/documents/${result.documentId}?${new URLSearchParams({
                        ...(result.page ? { page: result.page } : {}),
                        from: "search",
                      }).toString()}`}
                      state={{ from: "search" }}
                    >
                      Open document <span aria-hidden="true">↗</span>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Initial state before the first search */}
      {!loading && results === null && !error && (
        <section className="search-welcome">
          <div className="search-welcome__icon" aria-hidden="true">
            ✧
          </div>

          <h2>Your knowledge, one search away.</h2>

          <p>
            Search across your uploaded documents to discover
            relevant information, find specific pages, and explore
            matching content.
          </p>

          <div className="search-welcome__features">
            <div>
              <span aria-hidden="true">⌕</span>
              <strong>Smart search</strong>
              <p>Find relevant content using your search terms.</p>
            </div>

            <div>
              <span aria-hidden="true">▤</span>
              <strong>Precise filters</strong>
              <p>Narrow results by type, date, category, and tags.</p>
            </div>

            <div>
              <span aria-hidden="true">↗</span>
              <strong>Quick access</strong>
              <p>Open a document directly from your results.</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
