const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const edit = require('../services/documentEditService');
const diff = require('../utils/diff');
const study = require('../services/studyService');
const { chunkPages } = require('../utils/chunkText');
const { createPdf } = require('../utils/simplePdf');

const DOC = `Annual Report

Introduction

We think this is a really good report and we hope u like it. it has many things.

Methods

We surveyed forty orchards across the region in spring.

We surveyed forty orchards across the region in spring.

Conclusion

Overall the results was positive. Revenue went up.`;

test('edit intent detection', () => {
  for (const q of ['Make this more professional.', 'Fix the grammar.', 'Can you rewrite the introduction?', 'Please shorten the conclusion', 'Convert this into bullet points.', 'Remove repetitive content.', 'Improve the conclusion.']) {
    assert.ok(edit.isEditRequest(q), q);
  }
  for (const q of ['What is this document about?', 'What are the three main points?', 'Summarize this document', 'Compare the conclusions', 'What changed in 2024?']) {
    assert.ok(!edit.isEditRequest(q), q);
  }
});

test('edit targeting: sections, paragraphs', () => {
  const blocks = edit.splitBlocks(DOC);
  const label = (q) => edit.resolveTargets(blocks, q).label;
  assert.strictEqual(label('Rewrite the introduction'), 'introduction');
  assert.strictEqual(label('Improve the conclusion'), 'conclusion');
  assert.strictEqual(label('Shorten the Methods section'), '"Methods" section');
  assert.strictEqual(label('Fix paragraph 3'), 'paragraph 3');
  assert.strictEqual(label('Fix the grammar'), 'whole document');
});

test('edit proposal: preview, partial apply, stale guard, dedupe, failure', async () => {
  const fake = async (b) => b.replace('u like', 'you like').replace('results was', 'results were');
  const p = await edit.generateEditProposal({ text: DOC, instruction: 'Fix the grammar.', rewrite: fake });
  assert.deepStrictEqual(p.changes.map((c) => c.index), [2, 7]);
  assert.ok(p.changes[0].diff.some((s) => s.type === 'add' && s.text === 'you'));

  const one = edit.applyChanges(DOC, p.changes, [2]);
  assert.strictEqual(one.applied, 1);
  assert.ok(one.text.includes('you like') && one.text.includes('results was'));
  assert.ok(DOC.includes('u like'), 'original text untouched');

  const stale = edit.applyChanges(DOC.replace('we hope u like it', 'CHANGED'), p.changes);
  assert.strictEqual(stale.applied, 1, 'stale paragraph skipped');

  const dd = await edit.generateEditProposal({ text: DOC, instruction: 'Remove repetitive content.' });
  assert.strictEqual(dd.changes.length, 1);
  assert.strictEqual(dd.changes[0].type, 'delete');
  assert.strictEqual((edit.applyChanges(DOC, dd.changes).text.match(/surveyed forty/g) || []).length, 1);

  await assert.rejects(() => edit.generateEditProposal({ text: DOC, instruction: 'Fix it', rewrite: async () => { throw new Error('boom'); } }), /failed while editing/);
});

test('model output cleaning', () => {
  assert.strictEqual(edit.cleanModelOutput('<think>x</think>Here is the revised text:\n\n"Better text."'), 'Better text.');
});

test('diff: word and block level', () => {
  assert.deepStrictEqual(diff.wordDiff('the quick brown fox', 'the slow brown dog').filter((s) => s.type !== 'equal').map((s) => `${s.type}:${s.text}`), ['del:quick', 'add:slow', 'del:fox', 'add:dog']);
  const blocks = diff.blockDiff('a b\n\nc d\n\ne f', 'a b\n\nc X d\n\nnew para\n\ne f');
  assert.deepStrictEqual(diff.diffStats(blocks), { added: 1, removed: 0, modified: 1, unchanged: 2 });
  const wStats = diff.diffWordStats(blocks);
  assert.strictEqual(wStats.matched, 6);
  assert.strictEqual(wStats.added, 3);
  assert.strictEqual(wStats.removed, 0);
  assert.strictEqual(wStats.percent, 80);
});

test('chunking keeps page numbers and sections', () => {
  const chunks = chunkPages([{ page: 1, text: 'INTRODUCTION\n' + 'word '.repeat(900) }, { page: 2, text: '2. Methods\nWe did things.' }]);
  assert.ok(chunks.length >= 3);
  assert.strictEqual(chunks[0].pageNumber, 1);
  assert.strictEqual(chunks[0].section, 'INTRODUCTION');
  assert.strictEqual(chunks[chunks.length - 1].pageNumber, 2);
  assert.strictEqual(chunks[chunks.length - 1].section, '2. Methods');
});

test('study: JSON parsing, quiz validation, grounding, grading', () => {
  assert.deepStrictEqual(study.parseJsonLoose('<think>..</think>```json\n{"a":[1,2,],}\n```'), { a: [1, 2] });
  assert.strictEqual(study.parseJsonLoose('no json here'), null);

  const mcq = study.normalizeQuestion({ type: 'mcq', question: 'Which fruit grew most?', options: ['Apples', 'Pears', 'Plums', 'Figs'], answerIndex: 0, explanation: 'x' });
  assert.strictEqual(mcq.answerIndex, 0);
  assert.strictEqual(study.normalizeQuestion({ type: 'mcq', question: 'Which fruit grew most?', options: ['A', 'A', 'B', 'C'], answerIndex: 0 }), null);
  assert.strictEqual(study.normalizeQuestion({ type: 'tf', question: 'Revenue went up in 2024.', answer: 'True' }).answer, true);
  assert.strictEqual(study.normalizeQuestion({ type: 'short', question: 'What grew by twelve percent?', answer: '' }), null);

  const src = 'The orchard survey covered forty orchards. Revenue grew by twelve percent in 2024.';
  assert.ok(study.groundedIn(src, 'How many orchards were surveyed? forty orchards'));
  assert.ok(!study.groundedIn(src, 'Which spacecraft reached Jupiter? Voyager telescope'));

  const qs = [mcq, { type: 'tf', question: 'Revenue went up.', answer: true, explanation: '' }, { type: 'short', question: 'How much did revenue grow?', answer: 'twelve percent', explanation: '' }];
  const g = study.gradeQuiz(qs, [0, false, 'It grew by twelve percent']);
  assert.strictEqual(g.score, 2);
  assert.deepStrictEqual(g.details.map((d) => d.correct), [true, false, true]);
  assert.ok(!('answer' in study.stripAnswers(qs)[1]), 'answers hidden before submit');
});

test('PDF export is a valid, readable PDF (wrapping, pages, special chars)', () => {
  const long = 'This is a long line of text that must wrap across the page width. '.repeat(40);
  const lines = [{ text: 'Title (with) parens \\ and “quotes” – dash', bold: true, size: 16 }];
  for (let i = 0; i < 60; i++) lines.push({ text: `Message ${i}: ${long}`, gap: 6 });
  const buf = createPdf(lines);
  const f = path.join(os.tmpdir(), `mv-test-${process.pid}.pdf`);
  fs.writeFileSync(f, buf);
  try {
    assert.ok(buf.slice(0, 5).toString() === '%PDF-');
    try {
      execFileSync('qpdf', ['--check', f], { stdio: 'pipe' });
    } catch (e) {
      if (e.code === 'ENOENT') return; // qpdf not installed: skip structural check
      throw e;
    }
    const text = execFileSync('pdftotext', [f, '-'], { encoding: 'utf8' });
    assert.ok(text.includes('Message 59'));
    assert.ok(text.includes('Title (with) parens'));
  } finally {
    fs.rmSync(f, { force: true });
  }
});
