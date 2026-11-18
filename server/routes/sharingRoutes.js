const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const c = require('../controllers/sharingController');

const router = express.Router();
router.use(verifyFirebaseToken);

router.get('/shared', c.listSharedWithMe);
router.get('/shared/:id', c.viewShared);
router.get('/documents/:id/shares', c.listShares);
router.post('/documents/:id/shares', c.shareDocument);
router.delete('/documents/:id/shares/:shareId', c.revokeShare);

module.exports = router;
