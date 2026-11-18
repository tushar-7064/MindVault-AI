const multer = require('multer');

const ALLOWED_MIME_TYPES = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  // Images are read with OCR
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/tiff': 'tiff',
  'image/bmp': 'bmp',
  'image/webp': 'webp',
};

const maxFileSizeBytes = (Number(process.env.MAX_FILE_SIZE_MB) || 25) * 1024 * 1024;

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: maxFileSizeBytes },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES[file.mimetype]) {
      return cb(new Error('Unsupported file type. Allowed: PDF, DOCX, TXT, or an image (PNG, JPG, TIFF, BMP, WEBP).'));
    }
    cb(null, true);
  },
});

function fileTypeFromMime(mimetype) {
  return ALLOWED_MIME_TYPES[mimetype];
}

module.exports = { upload, fileTypeFromMime };

