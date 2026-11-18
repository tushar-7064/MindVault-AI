/** Wrap async route handlers so thrown errors reach errorHandler instead of crashing the process. */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
}

// Must have 4 args for Express to recognize it as an error handler.
function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  console.error('Error:', err);

  // Streaming responses may already have started; just close them.
  if (res.headersSent) return res.end();

  if (err instanceof multerErrorTypes.MulterError) {
    return res.status(400).json({ success: false, message: `File upload error: ${err.message}` });
  }

  const statusCode = err.statusCode || 500;
  const message = statusCode === 500 && process.env.NODE_ENV === 'production'
    ? 'Something went wrong. Please try again later.'
    : err.message || 'Something went wrong';

  res.status(statusCode).json({ success: false, message });
}

const multerErrorTypes = require('multer');

module.exports = { asyncHandler, ApiError, notFoundHandler, errorHandler };
