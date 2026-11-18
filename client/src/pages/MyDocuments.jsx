import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  listDocuments,
  deleteDocument,
} from "../services/documentService";
import { reprocessDocument } from "../services/featureService";
import "./MyDocuments.css";

const MyDocuments = () => {
  const navigate = useNavigate();

  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [deletingId, setDeletingId] = useState(null);
  const [reprocessingId, setReprocessingId] = useState(null);

  const loadDocuments = useCallback(async () => {
    try {
      setError("");

      const result = await listDocuments(1, 100);

      const docs = result?.documents || [];
      setDocuments(docs);
    } catch (err) {
      console.error("Failed to load documents:", err);

      setError(
        err?.response?.data?.message ||
        "Failed to load documents. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  // Automatically refresh documents while files are processing
  useEffect(() => {
    const hasProcessing = documents.some(
      (doc) => normalizeStatus(doc.status) === "processing"
    );

    if (!hasProcessing) return;

    const interval = setInterval(() => {
      loadDocuments();
    }, 3000);

    return () => clearInterval(interval);
  }, [documents, loadDocuments]);

  const normalizeStatus = (status) => {
    return String(status || "").toLowerCase();
  };

  const getFileName = (doc) => {
    return doc.file_name || doc.fileName || "Untitled document";
  };

  const getFileType = (doc) => {
    const type = doc.file_type || doc.fileType || "";

    if (type) {
      return String(type).replace(".", "").toUpperCase();
    }

    const name = getFileName(doc);
    const extension = name.split(".").pop();

    return extension ? extension.toUpperCase() : "FILE";
  };

  const getFileSize = (bytes) => {
    if (!bytes || bytes === 0) return "0 KB";

    const units = ["Bytes", "KB", "MB", "GB"];
    const index = Math.floor(Math.log(bytes) / Math.log(1024));

    return `${(bytes / Math.pow(1024, index)).toFixed(
      index === 0 ? 0 : 1
    )} ${units[index]}`;
  };

  const getDate = (doc) => {
    const date =
      doc.created_at ||
      doc.createdAt ||
      doc.uploaded_at ||
      doc.uploadedAt;

    if (!date) return "Unknown";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Unknown";
    }

    return parsedDate.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const getTimestamp = (doc) => {
    const date =
      doc.created_at ||
      doc.createdAt ||
      doc.uploaded_at ||
      doc.uploadedAt;

    if (!date) return 0;

    return new Date(date).getTime() || 0;
  };

  const getStatusText = (status) => {
    switch (normalizeStatus(status)) {
      case "ready":
        return "Ready";

      case "processing":
        return "Processing";

      case "failed":
        return "Failed";

      case "pending":
        return "Pending";

      default:
        return status || "Unknown";
    }
  };

  const filteredDocuments = useMemo(() => {
    let result = [...documents];

    // Search
    if (search.trim()) {
      const searchText = search.toLowerCase();

      result = result.filter(
        (doc) =>
          getFileName(doc).toLowerCase().includes(searchText) ||
          (doc.tags || []).some((tag) => tag.includes(searchText))
      );
    }

    // Category / tag filters (combine with the other filters)
    if (categoryFilter !== "all") {
      result = result.filter((doc) => doc.category === categoryFilter);
    }

    if (tagFilter !== "all") {
      result = result.filter((doc) => (doc.tags || []).includes(tagFilter));
    }

    // Filter
    if (filter !== "all") {
      result = result.filter(
        (doc) => getFileType(doc).toLowerCase() === filter.toLowerCase()
      );
    }

    // Sort
    result.sort((a, b) => {
      if (sortBy === "newest") {
        return getTimestamp(b) - getTimestamp(a);
      }

      if (sortBy === "oldest") {
        return getTimestamp(a) - getTimestamp(b);
      }

      if (sortBy === "name") {
        return getFileName(a)
          .toLowerCase()
          .localeCompare(getFileName(b).toLowerCase());
      }

      if (sortBy === "size") {
        return Number(b.file_size || b.fileSize || 0) -
          Number(a.file_size || a.fileSize || 0);
      }

      return 0;
    });

    return result;
  }, [documents, search, filter, categoryFilter, tagFilter, sortBy]);

  const totalDocuments = documents.length;

  const readyDocuments = documents.filter(
    (doc) => normalizeStatus(doc.status) === "ready"
  ).length;

  const processingDocuments = documents.filter(
    (doc) => normalizeStatus(doc.status) === "processing"
  ).length;

  const totalStorage = documents.reduce((total, doc) => {
    return (
      total +
      Number(doc.file_size || doc.fileSize || 0)
    );
  }, 0);

  const handleDelete = async (event, documentId) => {
    event.stopPropagation();

    const confirmed = window.confirm(
      "Are you sure you want to delete this document?"
    );

    if (!confirmed) return;

    try {
      setDeletingId(documentId);

      await deleteDocument(documentId);

      setDocuments((previous) =>
        previous.filter((doc) => doc.id !== documentId)
      );
    } catch (err) {
      console.error("Delete document error:", err);

      alert(
        err?.response?.data?.message ||
        "Failed to delete document."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleReprocess = async (event, documentId) => {
    event.stopPropagation();

    try {
      setReprocessingId(documentId);
      await reprocessDocument(documentId);
      await loadDocuments();
    } catch (err) {
      console.error("Reprocess document error:", err);
      alert(
        err?.response?.data?.message ||
        "Failed to retry document processing."
      );
    } finally {
      setReprocessingId(null);
    }
  };

  const handleDocumentClick = (documentId) => {
    navigate(`/documents/${documentId}`);
  };

  return (
    <div className="my-documents-page">
      <div className="documents-header">
        <div>
          <h1>My Documents</h1>
          <p>
            Manage your uploaded documents and use them with MindVault AI.
          </p>
        </div>

        <button
          className="upload-document-btn"
          onClick={() => navigate("/upload")}
        >
          <span>+</span>
          Upload Document
        </button>
      </div>

      {/* Statistics */}
      <div className="document-stats">
        <div className="stat-card">
          <div className="stat-icon">📄</div>
          <div>
            <span>Total Documents</span>
            <strong>{totalDocuments}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">✓</div>
          <div>
            <span>AI Ready</span>
            <strong>{readyDocuments}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">⏳</div>
          <div>
            <span>Processing</span>
            <strong>{processingDocuments}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">💾</div>
          <div>
            <span>Storage Used</span>
            <strong>{getFileSize(totalStorage)}</strong>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="documents-toolbar">
        <div className="search-box">
          <span>🔍</span>

          <input
            type="text"
            placeholder="Search documents..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <div className="toolbar-controls">
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">All Types</option>
            <option value="pdf">PDF</option>
            <option value="doc">DOC</option>
            <option value="docx">DOCX</option>
            <option value="txt">TXT</option>
            <option value="png">PNG</option>
            <option value="jpg">JPG</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="all">All Categories</option>
            {["Education", "Work", "Finance", "Research", "Personal", "Other"].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={tagFilter}
            onChange={(event) => setTagFilter(event.target.value)}
          >
            <option value="all">All Tags</option>
            {[...new Set(documents.flatMap((doc) => doc.tags || []))].sort().map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="name">Name A-Z</option>
            <option value="size">Largest First</option>
          </select>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="documents-error">
          <span>{error}</span>

          <button onClick={loadDocuments}>
            Retry
          </button>
        </div>
      )}

      {/* Loading */}
      {loading ? (
        <div className="documents-loading">
          <div className="loading-spinner"></div>
          <p>Loading your documents...</p>
        </div>
      ) : filteredDocuments.length === 0 ? (
        <div className="documents-empty">
          <div className="empty-icon">📂</div>

          <h2>
            {documents.length === 0
              ? "No documents yet"
              : "No documents found"}
          </h2>

          <p>
            {documents.length === 0
              ? "Upload your first document to start using MindVault AI."
              : "Try changing your search or filter."}
          </p>

          {documents.length === 0 && (
            <button
              className="upload-document-btn"
              onClick={() => navigate("/upload")}
            >
              Upload Your First Document
            </button>
          )}
        </div>
      ) : (
        <div className="documents-table-wrapper">
          <table className="documents-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Type</th>
                <th>Size</th>
                <th>Status</th>
                <th>Uploaded</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredDocuments.map((doc) => {
                const status = normalizeStatus(doc.status);

                return (
                  <tr
                    key={doc.id}
                    onClick={() => handleDocumentClick(doc.id)}
                    className="document-row"
                  >
                    <td>
                      <div className="document-name">
                        <div className="file-icon">
                          {getFileType(doc) === "PDF"
                            ? "📕"
                            : getFileType(doc) === "DOCX" ||
                              getFileType(doc) === "DOC"
                              ? "📘"
                              : "📄"}
                        </div>

                        <div>
                          <strong>{getFileName(doc)}</strong>
                          <small>
                            ID: {String(doc.id).slice(0, 8)}...
                          </small>
                          {(doc.category || (doc.tags || []).length > 0) && (
                            <small className="fx-doc-meta">
                              {doc.category && <span className="fx-chip">{doc.category}</span>}
                              {(doc.tags || []).map((tag) => (
                                <span key={tag} className="fx-chip fx-chip--tag">{tag}</span>
                              ))}
                            </small>
                          )}
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="file-type">
                        {getFileType(doc)}
                      </span>
                    </td>

                    <td>
                      {getFileSize(
                        Number(
                          doc.file_size ||
                          doc.fileSize ||
                          0
                        )
                      )}
                    </td>

                    <td>
                      <span
                        className={`status-badge status-${status}`}
                      >
                        <span className="status-dot"></span>
                        {getStatusText(doc.status)}
                      </span>
                    </td>

                    <td>{getDate(doc)}</td>

                    <td onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        {status === "failed" && (
                          <button
                            className="retry-document-btn"
                            onClick={(event) =>
                              handleReprocess(event, doc.id)
                            }
                            disabled={reprocessingId === doc.id}
                            title="Retry document processing"
                          >
                            {reprocessingId === doc.id ? "..." : "🔄 Retry"}
                          </button>
                        )}
                        <button
                          className="delete-document-btn"
                          onClick={(event) =>
                            handleDelete(event, doc.id)
                          }
                          disabled={deletingId === doc.id}
                          title="Delete document"
                        >
                          {deletingId === doc.id ? "..." : "🗑️"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bottom info */}
      {!loading && filteredDocuments.length > 0 && (
        <div className="documents-footer">
          Showing {filteredDocuments.length} of {documents.length} documents
        </div>
      )}
    </div>
  );
};

export default MyDocuments;