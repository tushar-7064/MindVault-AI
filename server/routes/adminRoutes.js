const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const requireAdmin = require('../middleware/requireAdmin');
const c = require('../controllers/adminController');

const router = express.Router();
router.use(verifyFirebaseToken, requireAdmin);

router.get('/stats', c.stats);
router.get('/users', c.listUsers);
router.get('/users/:id', c.getUser);
router.put('/users/:id/limits', c.updateLimits);

module.exports = router;
