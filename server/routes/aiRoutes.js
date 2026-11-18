const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { aiLimiter } = require('../middleware/rateLimiter');
const { summarize, explain, quiz, interviewQuestions } = require('../controllers/aiController');

const router = express.Router();
router.use(verifyFirebaseToken, aiLimiter);

router.post('/summarize', summarize);
router.post('/explain', explain);
router.post('/quiz', quiz);
router.post('/interview-questions', interviewQuestions);

module.exports = router;
