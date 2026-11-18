const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { asyncHandler } = require('../middleware/errorHandler');
const model = require('../models/notificationModel');

const router = express.Router();
router.use(verifyFirebaseToken);

router.get('/', asyncHandler(async (req, res) => {
  res.json({ success: true, data: await model.listNotifications(req.user.id, req.query.limit), message: 'Success' });
}));
router.post('/read-all', asyncHandler(async (req, res) => {
  await model.markAllRead(req.user.id);
  res.json({ success: true, data: {}, message: 'Success' });
}));
router.post('/:id/read', asyncHandler(async (req, res) => {
  if (/^[0-9a-f-]{36}$/i.test(req.params.id)) await model.markRead(req.user.id, req.params.id);
  res.json({ success: true, data: {}, message: 'Success' });
}));

module.exports = router;
