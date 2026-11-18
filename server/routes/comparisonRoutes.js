const express = require("express");
const verifyFirebaseToken = require("../middleware/verifyFirebaseToken");
const {
  compareTwoDocuments,
} = require("../controllers/comparisonController");

const router = express.Router();

// Protect comparison API with Firebase authentication
router.use(verifyFirebaseToken);

// POST /api/compare
router.post("/", compareTwoDocuments);

module.exports = router;