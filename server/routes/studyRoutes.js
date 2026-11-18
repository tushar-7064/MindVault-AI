const express = require('express');
const verifyFirebaseToken = require('../middleware/verifyFirebaseToken');
const { aiLimiter } = require('../middleware/rateLimiter');
const c = require('../controllers/studyController');

const router = express.Router();
router.use(verifyFirebaseToken);

router.get('/summary', c.getCachedSummary);
router.post('/summary', aiLimiter, c.summary);

router.post('/quizzes', aiLimiter, c.createQuiz);
router.get('/quizzes', c.listQuizzes);
router.get('/quizzes/:id', c.getQuiz);
router.post('/quizzes/:id/submit', c.submitQuiz);
router.delete('/quizzes/:id', c.deleteQuiz);

router.post('/flashcards', aiLimiter, c.createFlashcards);
router.get('/flashcards', c.listFlashcards);
router.get('/flashcards/:id', c.getFlashcards);
router.delete('/flashcards/:id', c.deleteFlashcards);

module.exports = router;
