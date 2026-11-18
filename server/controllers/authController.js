const { asyncHandler } = require('../middleware/errorHandler');
const { getUserStats } = require('../models/documentModel');
const { getLimits, getUsage } = require('../services/limitService');

// GET /api/auth/me - the authenticated user's profile, stats, usage and limits.
const getMe = asyncHandler(async (req, res) => {
  const [stats, usage, limits] = await Promise.all([
    getUserStats(req.user.id),
    getUsage(req.user.id),
    getLimits(req.user.id),
  ]);
  res.json({
    success: true,
    data: { user: req.user, stats, usage, limits },
    message: 'Success',
  });
});

module.exports = { getMe };
