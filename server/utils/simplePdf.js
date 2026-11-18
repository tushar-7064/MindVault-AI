/**
 * Minimal dependency-free PDF writer for text exports (Helvetica, A4-ish
 * letter size, word wrapping, pagination). Only Latin-1 characters are
 * supported; anything else is replaced with "?". Use the TXT export for
 * full Unicode.
 */
const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;
const MAX_W = PAGE_W - MARGIN * 2;

// Rough Helvetica advance widths (per 1000 em) good enough for wrapping.
function charWidth(ch, size, bold) {
  let w = 556;
  if ('iljtfI.,:;!|\'` '.includes(ch)) w = 278;
  else if ('mwMW@%'.includes(ch)) w = 833;
  else if (ch >= 'A' && ch <= 'Z') w = 667;
  return ((bold ? w * 1.06 : w) * size) / 1000;
}

const toLatin1 = (s) => String(s).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g, '?');
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

function wrap(text, size, bold) {
  const out = [];
  for (const para of toLatin1(text).split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    let width = 0;
    for (const word of para.split(/(\s+)/)) {
      const w = [...word].reduce((n, c) => n + charWidth(c, size, bold), 0);
      if (width + w > MAX_W && line.trim()) {
        out.push(line.trimEnd());
        line = '';
        width = 0;
        if (!word.trim()) continue;
      }
      // very long unbroken word: hard-split
      if (w > MAX_W) {
        for (const c of word) {
          const cw = charWidth(c, size, bold);
          if (width + cw > MAX_W) { out.push(line); line = ''; width = 0; }
          line += c; width += cw;
        }
      } else { line += word; width += w; }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** lines: [{ text, bold?, size?, gap? }] -> Buffer */
function createPdf(lines) {
  const pages = [[]];
  let y = PAGE_H - MARGIN;
  for (const item of lines) {
    const size = item.size || 10;
    const lead = size * 1.35;
    if (item.gap) y -= item.gap;
    for (const ln of wrap(item.text, size, item.bold)) {
      if (y - lead < MARGIN) { pages.push([]); y = PAGE_H - MARGIN; }
      y -= lead;
      if (ln) pages[pages.length - 1].push(`BT /${item.bold ? 'F2' : 'F1'} ${size} Tf ${MARGIN} ${y.toFixed(2)} Td (${esc(ln)}) Tj ET`);
    }
  }

  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  pages.forEach((ops, i) => {
    const content = ops.join('\n');
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`);
  });

  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => { out += `${String(o).padStart(10, '0')} 00000 n \n`; });
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

module.exports = { createPdf };
