const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const ocr = require('./ocrService');

const IMAGE_TYPES = ['png', 'jpg', 'jpeg', 'tiff', 'bmp', 'webp'];
const OCR_ENABLED = String(process.env.OCR_ENABLED || 'true').toLowerCase() !== 'false';
// A PDF whose text layer averages fewer characters per page than this is treated as scanned.
const OCR_MIN_CHARS_PER_PAGE = Number(process.env.OCR_MIN_CHARS_PER_PAGE) || 40;

/**
 * Extracts text from a file buffer as an array of pages:
 *   [{ page: <number|null>, text: <string> }]
 * PDFs are split per page so citations can point at the exact page.
 * DOCX/TXT have no reliable page boundaries, so they return one entry
 * with page = null.
 */
async function extractPages(buffer, fileType) {
  switch (fileType) {
    case 'pdf': {
      const pages = [];
      const parsed = await pdfParse(buffer, {
        // pdf-parse calls this once per page; we collect each page's text.
        pagerender: async (pageData) => {
          const content = await pageData.getTextContent({
            normalizeWhitespace: true,
            disableCombineTextItems: false,
          });
          let lastY;
          let text = '';
          for (const item of content.items) {
            if (lastY === item.transform[5] || lastY === undefined) {
              text += item.str;
            } else {
              text += '\n' + item.str;
            }
            lastY = item.transform[5];
          }
          pages.push({ page: pages.length + 1, text: cleanText(text) });
          return text;
        },
      });
      const nonEmpty = pages.filter((p) => p.text.length > 0);
      nonEmpty.numpages = parsed.numpages;
      if (nonEmpty.length > 0) return nonEmpty;
      // Per-page extraction produced nothing: fall back to the whole-document text
      // (no page numbers). Scanned PDFs with no text layer are handled by OCR in stage 3.
      return [{ page: null, text: cleanText(parsed.text) }];
    }
    case 'docx': {
      const result = await mammoth.extractRawText({ buffer });
      return [{ page: null, text: cleanText(result.value) }];
    }
    case 'txt': {
      return [{ page: null, text: cleanText(buffer.toString('utf-8')) }];
    }
    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
}

/**
 * Full extraction used by the processing pipeline.
 * Returns { pages, ocrUsed }. Images always go through OCR; PDFs fall back to
 * OCR when they have (almost) no text layer or cannot be parsed.
 */
async function extractDocument(buffer, fileType, { onStage } = {}) {
  if (IMAGE_TYPES.includes(fileType)) {
    if (!OCR_ENABLED) throw new Error('OCR is disabled (OCR_ENABLED=false), so images cannot be processed.');
    onStage?.('ocr');
    const text = cleanText(await ocr.ocrImage(buffer, fileType));
    return { pages: [{ page: 1, text }], ocrUsed: true };
  }

  let pages = [];
  let parseError = null;
  try {
    pages = await extractPages(buffer, fileType);
  } catch (err) {
    if (fileType !== 'pdf') throw err;
    parseError = err;
  }

  if (fileType === 'pdf' && OCR_ENABLED) {
    const total = pages.reduce((n, p) => n + p.text.length, 0);
    const pageCount = pages.numpages || pages.length || 1;
    const scanned = total / pageCount < OCR_MIN_CHARS_PER_PAGE;

    if (parseError || scanned) {
      try {
        onStage?.('ocr');
        const ocrPages = (await ocr.ocrPdf(buffer))
          .map((p) => ({ page: p.page, text: cleanText(p.text) }))
          .filter((p) => p.text.length > 0);
        const ocrTotal = ocrPages.reduce((n, p) => n + p.text.length, 0);
        if (ocrTotal > total) return { pages: ocrPages, ocrUsed: true };
      } catch (err) {
        // No usable text layer and OCR is unavailable/failed: surface a clear error.
        if (parseError || total === 0) {
          throw err.code === 'OCR_UNAVAILABLE' ? err : new Error(`Could not read this PDF: ${err.message}`);
        }
      }
    }
  }

  if (parseError) throw parseError;
  return { pages, ocrUsed: false };
}

/** Kept for backwards compatibility: whole document as one string. */
async function extractText(buffer, fileType) {
  const pages = await extractPages(buffer, fileType);
  return pages.map((p) => p.text).join('\n\n');
}

function cleanText(text) {
  return String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { extractText, extractPages, extractDocument, cleanText, IMAGE_TYPES };
