
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import {
  listConversations,
  deleteConversation,
} from "../services/chatService";

import Loader from "../components/Loader";
import ErrorBanner from "../components/ErrorBanner";

import "./ChatHistory.css";

export default function ChatHistory() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [sortOrder, setSortOrder] = useState("newest");

  const loadConversations = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");

    try {
      const response = await listConversations();

      setConversations(Array.isArray(response) ? response : []);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Unable to load your chat history. Please try again."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();

    return [...conversations]
      .filter((conversation) => {
        const title = conversation.title || "New Conversation";
        const lastMessage = conversation.last_message || "";

        return (
          !term ||
          title.toLowerCase().includes(term) ||
          lastMessage.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        const dateA = new Date(a.updated_at || 0).getTime();
        const dateB = new Date(b.updated_at || 0).getTime();

        if (sortOrder === "oldest") {
          return dateA - dateB;
        }

        if (sortOrder === "name") {
          return (a.title || "New Conversation").localeCompare(
            b.title || "New Conversation"
          );
        }

        return dateB - dateA;
      });
  }, [conversations, search, sortOrder]);

  async function handleDelete(conversation) {
    const title = conversation.title || "New Conversation";

    if (
      !window.confirm(
        `Delete "${title}"?\n\nThis action cannot be undone.`
      )
    ) {
      return;
    }

    setDeletingId(conversation.id);
    setError("");

    try {
      await deleteConversation(conversation.id);

      setConversations((current) =>
        current.filter((item) => item.id !== conversation.id)
      );
    } catch (err) {
      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Unable to delete this conversation. Please try again."
      );
    } finally {
      setDeletingId(null);
    }
  }

  function formatDate(value) {
    if (!value) return "Date unavailable";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Date unavailable";
    }

    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  }

  if (loading) {
    return (
      <div className="chat-history-page">
        <div className="chat-history-loading">
          <Loader label="Loading chat history..." />
        </div>
      </div>
    );
  }

  return (
    <div className="chat-history-page">
      {/* Page heading */}
      <header className="ch-header">
        <div className="ch-header__content">
          <span className="ch-eyebrow">MINDVAULT WORKSPACE</span>

          <h1>Chat History</h1>

          <p>
            Revisit your conversations and continue exploring your knowledge
            base.
          </p>
        </div>

        <Link to="/chat?new=true" className="ch-new-button">
          <span aria-hidden="true">＋</span>
          <span>New Conversation</span>
          <span aria-hidden="true" className="ch-button-arrow">
            ↗
          </span>
        </Link>
      </header>

      {/* Summary cards */}
      <section className="ch-stats" aria-label="Conversation statistics">
        <div className="ch-stat-card">
          <div className="ch-stat-card__icon ch-stat-card__icon--purple">
            <span aria-hidden="true">▤</span>
          </div>

          <div>
            <span className="ch-stat-card__label">Total conversations</span>
            <strong>{conversations.length}</strong>
          </div>
        </div>

        <div className="ch-stat-card">
          <div className="ch-stat-card__icon ch-stat-card__icon--blue">
            <span aria-hidden="true">◷</span>
          </div>

          <div>
            <span className="ch-stat-card__label">Recently viewed list</span>
            <strong>{filteredConversations.length}</strong>
          </div>
        </div>
      </section>

      {/* Errors */}
      <ErrorBanner message={error} />

      {/* Conversation list */}
      <section className="ch-panel">
        <div className="ch-panel__header">
          <div>
            <h2>Your conversations</h2>
            <p>Search, open, or manage your previous AI chats.</p>
          </div>

          <button
            type="button"
            className="ch-refresh-button"
            onClick={() => loadConversations(true)}
            disabled={refreshing || deletingId !== null}
            title="Refresh conversations"
          >
            <span aria-hidden="true" className={refreshing ? "ch-spinning" : ""}>
              ↻
            </span>
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        <div className="ch-toolbar">
          <label className="ch-search">
            <span aria-hidden="true" className="ch-search__icon">
              ⌕
            </span>

            <input
              type="search"
              placeholder="Search conversations or messages..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search conversations"
            />

            {search && (
              <button
                type="button"
                className="ch-search__clear"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </label>

          <label className="ch-sort">
            <span>Sort by</span>

            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              aria-label="Sort conversations"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
        </div>

        <div className="ch-list-summary">
          <span>
            Showing{" "}
            <strong>{filteredConversations.length}</strong>{" "}
            of <strong>{conversations.length}</strong> conversations
          </span>
        </div>

        {filteredConversations.length === 0 ? (
          <div className="ch-empty">
            <div className="ch-empty__icon" aria-hidden="true">
              {search ? "⌕" : "✦"}
            </div>

            <h3>
              {search
                ? "No matching conversations"
                : "Your story starts here"}
            </h3>

            <p>
              {search
                ? "Try a different keyword or clear your search to see all conversations."
                : "Start a conversation with MindVault AI to ask questions about your uploaded documents."}
            </p>

            {search ? (
              <button
                type="button"
                className="ch-secondary-button"
                onClick={() => setSearch("")}
              >
                Clear search
              </button>
            ) : (
              <Link to="/chat?new=true" className="ch-new-button ch-new-button--small">
                ＋ Start your first conversation
              </Link>
            )}
          </div>
        ) : (
          <div className="ch-list">
            {filteredConversations.map((conversation) => {
              const title = conversation.title || "New Conversation";
              const lastMessage =
                conversation.last_message || "No messages yet";

              const isDeleting = deletingId === conversation.id;

              return (
                <article
                  key={conversation.id}
                  className={`ch-conversation ${isDeleting ? "ch-conversation--deleting" : ""
                    }`}
                >
                  <div className="ch-conversation__icon" aria-hidden="true">
                    <span>✦</span>
                  </div>

                  <div className="ch-conversation__content">
                    <Link
                      to={`/chat/${conversation.id}`}
                      className="ch-conversation__title"
                    >
                      {title}
                    </Link>

                    <p className="ch-conversation__preview">
                      {lastMessage}
                    </p>

                    <div className="ch-conversation__meta">
                      <span className="ch-status-dot" />
                      <span>{formatDate(conversation.updated_at)}</span>
                    </div>
                  </div>

                  <div className="ch-conversation__actions">
                    <Link
                      to={`/chat/${conversation.id}`}
                      className="ch-open-button"
                      aria-label={`Open ${title}`}
                    >
                      Open <span aria-hidden="true">↗</span>
                    </Link>

                    <button
                      type="button"
                      className="ch-delete-button"
                      onClick={() => handleDelete(conversation)}
                      disabled={deletingId !== null}
                      aria-label={`Delete ${title}`}
                      title="Delete conversation"
                    >
                      {isDeleting ? (
                        <span className="ch-button-spinner" />
                      ) : (
                        <span aria-hidden="true">⌫</span>
                      )}
                      <span>{isDeleting ? "Deleting..." : "Delete"}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <footer className="ch-footer">
        <span aria-hidden="true">✦</span>
        Your conversations are ready whenever you need them.
      </footer>
    </div>
  );
}
