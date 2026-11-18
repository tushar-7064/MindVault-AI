/**
 * OCR for scanned PDFs and images, using the Tesseract command-line tool
 * (and Poppler's pdftoppm to turn PDF pages into images).
 *
 * Requirements on the machine running the server:
 *   - Tesseract OCR   (https://github.com/tesseract-ocr/tesseract)
 *   - Poppler         (pdftoppm; only needed for scanned PDFs)
 * Configure with TESSERACT_PATH / PDFTOPPM_PATH if they are not on PATH.
 */
const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const execFileAsync = promisify(execFile);

const TESSERACT = process.env.TESSERACT_PATH || 'tesseract';
const PDFTOPPM = process.env.PDFTOPPM_PATH || 'pdftoppm';
const OCR_LANG = process.env.OCR_LANG || 'eng';
const OCR_DPI = Number(process.env.OCR_DPI) || 200;
const OCR_MAX_PAGES = Number(process.env.OCR_MAX_PAGES) || 50;
const OCR_TIMEOUT_MS = Number(process.env.OCR_TIMEOUT_MS) || 120000;

class OcrUnavailableError extends Error {
  constructor(tool) {
    super(
      `OCR is not available: "${tool}" was not found. Install Tesseract OCR (and Poppler for scanned PDFs) or set TESSERACT_PATH / PDFTOPPM_PATH.`
    );
    this.code = 'OCR_UNAVAILABLE';
  }
}

async function run(bin, args, label, options = {}) {
  try {
    return await execFileAsync(bin, args, {
      timeout: OCR_TIMEOUT_MS,
      maxBuffer: 64 * 1024 * 1024,
      ...options,
    });
  } catch (err) {
    if (err.code === 'ENOENT') throw new OcrUnavailableError(label);
    if (err.killed) throw new Error(`OCR timed out while running ${label}`);
    throw new Error(`OCR failed (${label}): ${(err.stderr || err.message || '').toString().slice(0, 300)}`);
  }
}

async function isAvailable() {
  try {
    await execFileAsync(TESSERACT, ['--version'], { timeout: 10000 });
    return true;
  } catch {
    return false;
  }
}

async function withTempDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mindvault-ocr-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function tesseractFile(file) {
  const { stdout } = await run(TESSERACT, [file, 'stdout', '-l', OCR_LANG, '--psm', '3'], 'tesseract');
  return stdout;
}

/** OCR a single image (png/jpg/tiff/bmp/webp...). Returns plain text. */
async function ocrImage(buffer, extension = 'png') {
  const ext = String(extension).replace(/[^a-z0-9]/gi, '') || 'png';
  return withTempDir(async (dir) => {
    const file = path.join(dir, `input.${ext}`);
    await fs.writeFile(file, buffer);
    return tesseractFile(file);
  });
}

/** OCR every page of a PDF (up to OCR_MAX_PAGES). Returns [{ page, text }]. */
async function ocrPdf(buffer) {
  return withTempDir(async (dir) => {
    const pdfFile = path.join(dir, 'input.pdf');
    await fs.writeFile(pdfFile, buffer);

    await run(
      PDFTOPPM,
      ['-r', String(OCR_DPI), '-l', String(OCR_MAX_PAGES), '-png', pdfFile, path.join(dir, 'page')],
      'pdftoppm'
    );

    const images = (await fs.readdir(dir))
      .filter((f) => /^page-\d+\.png$/.test(f))
      .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));

    const pages = [];
    for (const img of images) {
      const text = await tesseractFile(path.join(dir, img));
      pages.push({ page: parseInt(img.match(/\d+/)[0], 10), text });
    }
    return pages;
  });
}

module.exports = { ocrImage, ocrPdf, isAvailable, OcrUnavailableError, OCR_MAX_PAGES };
