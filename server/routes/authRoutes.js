const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { getMe } = require('../controllers/authController');

const router = express.Router();
router.get('/me', verifyFirebaseToken, getMe);

module.exports = router;
