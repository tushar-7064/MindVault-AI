const express = require("express");

const verifyFirebaseToken = require("../middleware/verifyFirebaseToken");

const { upload } = require("../middleware/uploadMiddleware");

const { aiLimiter } = require("../middleware/rateLimiter");

const {
  uploadDocument,
  listDocuments,
  getDocument,
  deleteDocument,
  listCategories,
  listTags,
  updateCategory,
  addDocumentTag,
  removeDocumentTag,
  reprocessDocument,
  listVersions,
  compareVersions,
  getVersion,
  downloadVersion,
  restoreVersion,
  previewEdit,
  getEditProposal,
  applyEdit,
  cancelEdit,
} = require("../controllers/documentController");

const router = express.Router();

/* =========================================================
   AUTHENTICATION
========================================================= */

router.use(verifyFirebaseToken);

/* =========================================================
   DOCUMENT ROUTES
========================================================= */

// GET /api/documents?page=1&limit=20
router.get("/", listDocuments);

// POST /api/documents
router.post("/", upload.single("file"), uploadDocument);

// Static routes must come before "/:id"
router.get("/categories", listCategories);
router.get("/tags", listTags);

// Reject malformed ids early (also keeps Postgres from throwing on bad UUIDs)
router.param("id", (req, res, next, id) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? next()
    : res.status(400).json({ success: false, message: "Invalid document id" })
);

// GET /api/documents/:id
router.get("/:id", getDocument);

// Category & tags
router.put("/:id/category", updateCategory);
router.post("/:id/tags", addDocumentTag);
router.delete("/:id/tags/:tag", removeDocumentTag);

// Retry / re-embed
router.post("/:id/reprocess", aiLimiter, reprocessDocument);

// Versions
router.get("/:id/versions", listVersions);
router.get("/:id/versions/compare", compareVersions);
router.get("/:id/versions/:n", getVersion);
router.get("/:id/versions/:n/download", downloadVersion);
router.post("/:id/versions/:n/restore", restoreVersion);

// AI edit: preview -> apply / cancel
router.post("/:id/edit/preview", aiLimiter, previewEdit);
router.get("/:id/edits/:proposalId", getEditProposal);
router.post("/:id/edits/:proposalId/apply", applyEdit);
router.post("/:id/edits/:proposalId/cancel", cancelEdit);

// DELETE /api/documents/:id
router.delete("/:id", deleteDocument);

module.exports = router;