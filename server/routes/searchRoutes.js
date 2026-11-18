const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { search } = require('../controllers/searchController');

const router = express.Router();
router.post('/', verifyFirebaseToken, search);

module.exports = router;
