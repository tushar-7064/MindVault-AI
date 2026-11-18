const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { aiLimiter } = require('../middleware/rateLimiter');
const {
  chat, chatStream, exportConversation, listConversations, getConversation, getMessages, deleteConversation,
} = require('../controllers/chatController');

const router = express.Router();
router.use(verifyFirebaseToken);

router.post('/chat', aiLimiter, chat);
router.post('/chat/stream', aiLimiter, chatStream);
router.get('/conversations/:id/export', exportConversation);
router.get('/conversations', listConversations);
router.get('/conversations/:id', getConversation);
router.get('/conversations/:id/messages', getMessages);
router.delete('/conversations/:id', deleteConversation);

module.exports = router;
