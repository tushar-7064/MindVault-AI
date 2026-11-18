
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import api from "../services/api";
import { listDocuments } from "../services/documentService";
import { listConversations } from "../services/chatService";

import StatCard from "../components/StatCard";
import DocumentRow from "../components/DocumentRow";
import Loader from "../components/Loader";
import ErrorBanner from "../components/ErrorBanner";
import { useAuth } from "../context/AuthContext";

import "./Dashboard.css";

const formatStorage = (bytes) => {
  const size = Number(bytes) || 0;

  if (size >= 1024 ** 3) {
    return `${(size / 1024 ** 3).toFixed(2)} GB`;
  }

  if (size >= 1024 ** 2) {
    return `${(size / 1024 ** 2).toFixed(1)} MB`;
  }

  if (size > 0) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return "0 MB";
};

function Dashboard() {
  const { currentUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userData, setUserData] = useState({});
  const [documents, setDocuments] = useState([]);
  const [conversations, setConversations] = useState([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [meRes, docsRes, chatsRes] = await Promise.all([
        api.get("/auth/me"),
        listDocuments(1, 5),
        listConversations(),
      ]);

      const me = meRes?.data?.data ?? {};

      const docs =
        docsRes?.documents ??
        docsRes?.data?.documents ??
        [];

      const chats = Array.isArray(chatsRes)
        ? chatsRes
        : chatsRes?.conversations ??
        chatsRes?.data?.conversations ??
        [];

      setUserData(me);
      setDocuments(Array.isArray(docs) ? docs.slice(0, 5) : []);
      setConversations(Array.isArray(chats) ? chats.slice(0, 5) : []);
    } catch (err) {
      setError(
        err?.response?.data?.message ||
        err?.message ||
        "Unable to load dashboard data. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return <Loader />;
  }

  const stats = userData?.stats ?? {};

  const displayName =
    currentUser?.displayName ||
    userData?.displayName ||
    userData?.name ||
    currentUser?.email?.split("@")[0] ||
    "there";

  const totalDocuments =
    stats.totalDocuments ??
    stats.total_documents ??
    documents.length;

  const totalQuestions =
    stats.totalQuestions ??
    stats.total_questions ??
    0;

  const storageUsed =
    stats.storageUsed ??
    stats.storage_used ??
    stats.storageBytes ??
    stats.storage_bytes ??
    0;

  const totalConversations =
    stats.totalConversations ??
    stats.total_conversations ??
    conversations.length;

  return (
    <div className="dashboard-page">
      {/* Page heading */}
      <header className="page-header">
        <div className="page-header__welcome">
          <h1>Welcome back, {displayName}! 👋</h1>
          <p>
            Here's what's happening with your knowledge base today.
          </p>
        </div>

        <div className="page-header__actions">
          <Link
            to="/documents/upload"
            className="btn btn-secondary"
          >
            + Quick Upload
          </Link>

          <Link to="/chat" className="btn btn-primary">
            ✦ Ask AI
          </Link>
        </div>
      </header>

      {/* Errors */}
      {error && (
        <div className="dashboard-error">
          <ErrorBanner message={error} />

          <button
            type="button"
            className="dashboard-retry"
            onClick={loadDashboard}
          >
            Retry
          </button>
        </div>
      )}

      {/* Statistics */}
      <section className="dashboard-section">
        <h2 className="dashboard-section__title">
          Workspace Overview
        </h2>

        <div className="stat-grid">
          <StatCard
            icon="📁"
            label="Total Documents"
            value={totalDocuments}
          />

          <StatCard
            icon="💬"
            label="Total Questions"
            value={totalQuestions}
          />

          <StatCard
            icon="☁️"
            label="Storage Used"
            value={formatStorage(storageUsed)}
          />

          <StatCard
            icon="🗂️"
            label="Conversations"
            value={totalConversations}
          />
        </div>
      </section>

      {/* Recent activity */}
      <section className="dashboard-section">
        <h2 className="dashboard-section__title">
          Recent Activity
        </h2>

        <div className="dashboard-grid">
          {/* Documents */}
          <section className="panel">
            <div className="panel__header">
              <div>
                <h3>Recent Documents</h3>
                <p>Your latest uploads</p>
              </div>

              <Link to="/documents" className="panel__link">
                View all →
              </Link>
            </div>

            {documents.length === 0 ? (
              <div className="dashboard-empty">
                <span className="dashboard-empty__icon">📄</span>
                <h3>No documents yet</h3>
                <p>Upload a document to get started.</p>

                <Link
                  to="/documents/upload"
                  className="btn btn-primary"
                >
                  Upload Document
                </Link>
              </div>
            ) : (
              <div className="doc-list">
                {documents.map((document, index) => (
                  <div
                    className="dashboard-document"
                    key={
                      document.id ??
                      document._id ??
                      document.document_id ??
                      `document-${index}`
                    }
                  >
                    <DocumentRow
                      document={document}
                      onDelete={() => { }}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Conversations */}
          <section className="panel">
            <div className="panel__header">
              <div>
                <h3>Recent Conversations</h3>
                <p>Your AI chat history</p>
              </div>

              <Link to="/chat-history" className="panel__link">
                View all →
              </Link>
            </div>

            {conversations.length === 0 ? (
              <div className="dashboard-empty">
                <span className="dashboard-empty__icon">💬</span>
                <h3>No conversations yet</h3>
                <p>Start a conversation with your AI assistant.</p>

                <Link to="/chat" className="btn btn-primary">
                  Start Chatting
                </Link>
              </div>
            ) : (
              <div className="convo-list">
                {conversations.map((conversation, index) => {
                  const id =
                    conversation.id ??
                    conversation._id ??
                    conversation.conversation_id;

                  const title =
                    conversation.title ||
                    conversation.name ||
                    "Untitled Conversation";

                  const message =
                    typeof conversation.last_message === "string"
                      ? conversation.last_message
                      : "";

                  return (
                    <Link
                      className="convo-item"
                      to={id ? `/chat/${id}` : "/chat-history"}
                      key={id ?? `conversation-${index}`}
                    >
                      <span
                        className="convo-item__icon"
                        aria-hidden="true"
                      >
                        ✦
                      </span>

                      <span className="convo-item__content">
                        <span className="convo-item__title">
                          {title}
                        </span>

                        <span className="convo-item__preview">
                          {message
                            ? message.length > 80
                              ? `${message.slice(0, 80)}…`
                              : message
                            : "Continue your AI conversation"}
                        </span>
                      </span>

                      <span
                        className="convo-item__arrow"
                        aria-hidden="true"
                      >
                        →
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
