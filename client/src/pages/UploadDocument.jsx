import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { uploadDocument } from "../services/documentService";

export default function UploadDocument() {
  const navigate = useNavigate();

  const [selectedFile, setSelectedFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [success, setSuccess] = useState(false);

  // =========================================================
  // FILE VALIDATION
  // =========================================================
  const handleFileChange = (file) => {
    if (!file) return;

    const allowedTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
      "image/png",
      "image/jpeg",
      "image/tiff",
      "image/bmp",
      "image/webp",
    ];

    const maxSize = 10 * 1024 * 1024;

    if (!allowedTypes.includes(file.type)) {
      alert("Please upload a PDF, DOCX, TXT, or image (PNG, JPG) file.");
      return;
    }

    if (file.size > maxSize) {
      alert("File size must be less than 10 MB.");
      return;
    }

    setSelectedFile(file);
    setSuccess(false);
    setUploadProgress(0);
  };

  // =========================================================
  // INPUT CHANGE
  // =========================================================
  const handleInputChange = (event) => {
    const file = event.target.files?.[0];

    if (file) {
      handleFileChange(file);
    }

    // Allows selecting the same file again
    event.target.value = "";
  };

  // =========================================================
  // DRAG & DROP
  // =========================================================
  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();

    setDragActive(false);

    const file = event.dataTransfer.files?.[0];

    if (file) {
      handleFileChange(file);
    }
  };

  // =========================================================
  // REMOVE FILE
  // =========================================================
  const removeFile = () => {
    if (uploading) return;

    setSelectedFile(null);
    setUploadProgress(0);
    setSuccess(false);
  };

  // =========================================================
  // FORMAT FILE SIZE
  // =========================================================
  const formatFileSize = (bytes) => {
    if (!bytes) return "0 KB";

    const mb = bytes / (1024 * 1024);

    if (mb >= 1) {
      return `${mb.toFixed(2)} MB`;
    }

    return `${Math.ceil(bytes / 1024)} KB`;
  };

  // =========================================================
  // FILE ICON
  // =========================================================
  const getFileIcon = (file) => {
    if (!file) return "FILE";

    if (file.type === "application/pdf") {
      return "PDF";
    }

    if (
      file.type === "application/msword" ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      return "DOC";
    }

    return "TXT";
  };

  // =========================================================
  // UPLOAD DOCUMENT
  // React → Node API → cloud object storage
  // =========================================================
  const handleUpload = async () => {
    if (!selectedFile) {
      alert("Please select a document first.");
      return;
    }

    if (uploading) return;

    try {
      setUploading(true);
      setSuccess(false);
      setUploadProgress(0);

      console.log("=================================");
      console.log("Starting document upload...");
      console.log("File:", selectedFile.name);
      console.log("Size:", selectedFile.size);
      console.log("Type:", selectedFile.type);
      console.log("=================================");

      const result = await uploadDocument(
        selectedFile,
        (progress) => {
          const safeProgress = Math.min(
            100,
            Math.max(0, Number(progress) || 0)
          );

          setUploadProgress(safeProgress);
        }
      );

      console.log("Upload successful:", result);

      setUploadProgress(100);
      setUploading(false);
      setSuccess(true);
    } catch (error) {
      console.error("=================================");
      console.error("DOCUMENT UPLOAD ERROR");
      console.error("Error:", error);
      console.error("Response:", error?.response);
      console.error("Message:", error?.message);
      console.error("=================================");

      setUploading(false);
      setUploadProgress(0);

      let message = "Something went wrong while uploading.";

      if (error?.response?.data?.message) {
        message = error.response.data.message;
      } else if (error?.message) {
        message = error.message;
      }

      alert(`Upload failed: ${message}`);
    }
  };

  // =========================================================
  // VIEW DOCUMENTS
  // =========================================================
  const handleViewDocuments = () => {
    navigate("/documents");
  };

  // =========================================================
  // UI
  // =========================================================
  return (
    <div className="upload-page">

      {/* HEADER */}
      <div className="upload-page-header">
        <div>
          <Link to="/documents" className="upload-back-link">
            ← Back to Documents
          </Link>

          <div className="upload-title-block">
            <div className="upload-title-icon">
              ↑
            </div>

            <div>
              <h2>Upload Document</h2>

              <p>
                Add new knowledge to your personal vault
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* SUCCESS MESSAGE */}
      {success && (
        <div className="upload-success-message">
          <div className="success-icon">
            ✓
          </div>

          <div>
            <strong>
              Document uploaded successfully
            </strong>

            <p>
              Your document has been added to your knowledge vault.
            </p>
          </div>

          <button
            type="button"
            className="success-view-button"
            onClick={handleViewDocuments}
          >
            View Documents →
          </button>
        </div>
      )}

      {/* MAIN CONTENT */}
      <div className="upload-content">

        {/* LEFT SIDE */}
        <div className="upload-main-card">

          <div className="upload-card-header">
            <div>
              <h3>
                Upload your document
              </h3>

              <p>
                Supported formats: PDF, DOCX, TXT, images (scanned text is read with OCR)
              </p>
            </div>

            <div className="upload-limit">
              Max 10 MB
            </div>
          </div>

          {/* DROP ZONE */}
          {!selectedFile ? (
            <div
              className={`upload-dropzone ${
                dragActive ? "drag-active" : ""
              }`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="upload-cloud-icon">
                ↑
              </div>

              <h3>
                Drop your document here
              </h3>

              <p>
                or choose a file from your computer
              </p>

              <label className="choose-file-button">
                <span>
                  Choose File
                </span>

                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.tiff,.bmp,.webp,image/png,image/jpeg,image/tiff,image/bmp,image/webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  onChange={handleInputChange}
                  disabled={uploading}
                  hidden
                />
              </label>

              <div className="upload-supported">
                <span>PDF</span>
                <span>DOC</span>
                <span>DOCX</span>
                <span>TXT</span>
              </div>
            </div>
          ) : (
            /* SELECTED FILE */
            <div className="selected-file-container">

              <div className="selected-file">

                <div className="selected-file-icon">
                  {getFileIcon(selectedFile)}
                </div>

                <div className="selected-file-info">
                  <strong>
                    {selectedFile.name}
                  </strong>

                  <span>
                    {formatFileSize(selectedFile.size)}
                  </span>
                </div>

                <button
                  type="button"
                  className="remove-file-button"
                  onClick={removeFile}
                  disabled={uploading}
                  title="Remove file"
                >
                  ×
                </button>
              </div>

              {/* UPLOAD PROGRESS */}
              {uploading && (
                <div className="upload-progress-container">

                  <div className="progress-header">
                    <span>
                      Uploading document...
                    </span>

                    <strong>
                      {uploadProgress}%
                    </strong>
                  </div>

                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${uploadProgress}%`,
                      }}
                    />
                  </div>

                  <p>
                    Uploading your document securely to
                    secure cloud storage.
                  </p>
                </div>
              )}

              {/* SUCCESS */}
              {success && (
                <div className="upload-file-success">
                  ✓ Document uploaded successfully
                </div>
              )}
            </div>
          )}

          {/* ACTIONS */}
          <div className="upload-actions">

            <Link
              to="/documents"
              className="upload-cancel-button"
            >
              Cancel
            </Link>

            <button
              type="button"
              className="upload-submit-button"
              onClick={handleUpload}
              disabled={
                !selectedFile ||
                uploading ||
                success
              }
            >
              {uploading ? (
                <>
                  <span className="button-spinner"></span>
                  Uploading...
                </>
              ) : success ? (
                <>
                  ✓ Uploaded
                </>
              ) : (
                <>
                  ↑ Upload Document
                </>
              )}
            </button>
          </div>
        </div>

        {/* RIGHT SIDE */}
        <aside className="upload-info-card">

          <div className="info-card-icon">
            ✦
          </div>

          <h3>
            What happens after upload?
          </h3>

          <p>
            MindVault AI processes your document so you can
            search and chat with your knowledge.
          </p>

          {/* STEP 1 */}
          <div className="processing-step">
            <div className="processing-number">
              01
            </div>

            <div>
              <strong>
                Secure Upload
              </strong>

              <span>
                Your document is securely stored in your account.
              </span>
            </div>
          </div>

          {/* STEP 2 */}
          <div className="processing-step">
            <div className="processing-number">
              02
            </div>

            <div>
              <strong>
                Document Processing
              </strong>

              <span>
                Content is extracted and divided into useful
                sections.
              </span>
            </div>
          </div>

          {/* STEP 3 */}
          <div className="processing-step">
            <div className="processing-number">
              03
            </div>

            <div>
              <strong>
                AI Embeddings
              </strong>

              <span>
                Your content is converted into searchable
                knowledge.
              </span>
            </div>
          </div>

          {/* STEP 4 */}
          <div className="processing-step">
            <div className="processing-number">
              04
            </div>

            <div>
              <strong>
                Ready for AI
              </strong>

              <span>
                Ask questions and get answers from your
                documents.
              </span>
            </div>
          </div>

          {/* SECURITY */}
          <div className="upload-security">
            <span className="security-icon">
              🔒
            </span>

            <div>
              <strong>
                Your data stays private
              </strong>

              <p>
                Documents are scoped to your account.
              </p>
            </div>
          </div>

        </aside>
      </div>
    </div>
  );
}