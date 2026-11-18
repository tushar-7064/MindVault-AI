const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ocr = require('../services/ocrService');
const { extractDocument } = require('../services/textExtractionService');

// Needs Tesseract (and Python Pillow to draw a fixture); skipped when unavailable.
test('OCR reads a scanned image and a scanned PDF', async (t) => {
  if (!(await ocr.isAvailable())) return t.skip('tesseract not installed');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv-ocr-'));
  const png = path.join(dir, 'scan.png');
  const pdf = path.join(dir, 'scan.pdf');
  try {
    execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw, ImageFont
import glob
f=glob.glob('/usr/share/fonts/**/DejaVuSans.ttf',recursive=True)
font=ImageFont.truetype(f[0],34) if f else ImageFont.load_default()
def page(lines):
    im=Image.new('RGB',(1240,1600),'white');d=ImageDraw.Draw(im);y=120
    for l in lines: d.text((100,y),l,fill='black',font=font);y+=70
    return im
a=page(['INTRODUCTION','Revenue grew by twelve percent in 2024.']);b=page(['2. Methods','We surveyed forty orchards.'])
a.save(r'${png}');a.save(r'${pdf}',save_all=True,append_images=[b])`]);
  } catch {
    return t.skip('python3/Pillow not available to build the fixture');
  }
  const img = await extractDocument(fs.readFileSync(png), 'png');
  assert.ok(img.ocrUsed && /twelve percent/i.test(img.pages[0].text));
  const doc = await extractDocument(fs.readFileSync(pdf), 'pdf');
  assert.ok(doc.ocrUsed);
  assert.deepStrictEqual(doc.pages.map((p) => p.page), [1, 2]);
  assert.ok(/orchards/i.test(doc.pages[1].text));
  await assert.rejects(() => ocr.ocrImage(Buffer.from('not an image'), 'png'), /OCR failed/);
  fs.rmSync(dir, { recursive: true, force: true });
});
