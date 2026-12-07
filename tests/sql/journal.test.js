// The journal book (print / zip) and the small zip writer.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const ROOT = path.resolve(__dirname, '..', '..');

test('journal book: days with something in them, oldest first, by year; media in place', async () => {
  const { bookEntries, bookHtml, bookMarkdown } = await import(path.join(ROOT, 'js/modules/journal-book.js'));
  const doc = {
    journal: [
      { id: 'j1', date: '2026-12-05', mood: 4, text: 'A walk <in> the snow\n\nThen tea.' },
      { id: 'j2', date: '2026-11-30', mood: null, text: '' },
      { id: 'j3', date: '2025-06-01', mood: 2, text: 'Older' },
      { id: 'j4', date: '2026-12-01', mood: 5, text: 'gone', deletedAt: '2026-12-02' },
    ],
    images: [{ id: 'p1', entity: 'journal', entityId: 'j1', createdAt: '1' }, { id: 'v1', entity: 'journal', entityId: 'j1', kind: 'video', path: 'x/y.mp4', duration: 75, createdAt: '2' }],
  };
  const all = bookEntries(doc, 'all');
  assert.deepStrictEqual(all.map((e) => e.date), ['2025-06-01', '2026-12-05']);
  assert.deepStrictEqual(bookEntries(doc, '2026').map((e) => e.date), ['2026-12-05']);
  const h = bookHtml(all, { src: (m) => `media/${m.id}.jpg`, video: (m) => (m.kind === 'video' ? 'media/v1.mp4' : '') });
  assert.match(h, /Saturday 5 December 2026/);
  assert.match(h, /A walk &lt;in&gt; the snow/);
  assert.match(h, /<video controls[^>]+src="media\/v1.mp4"/);
  assert.match(h, /December 2026/);
  const md = bookMarkdown(all, { name: (m) => `media/${m.id}` });
  assert.match(md, /### Saturday 5 December 2026 · Good/);
  assert.match(md, /\[Video\]\(media\/v1\)/);
});

test('zip: files open with unzip and keep their bytes', async () => {
  const { makeZip } = await import(path.join(ROOT, 'js/modules/zip.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-zip-'));
  const file = path.join(dir, 't.zip');
  fs.writeFileSync(file, makeZip([{ name: 'journal.md', data: '# Café' }, { name: 'media/a.bin', data: new Uint8Array([0, 1, 255]) }]));
  try { execFileSync('unzip', ['-t', file], { stdio: 'pipe' }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  assert.strictEqual(execFileSync('unzip', ['-p', file, 'journal.md']).toString(), '# Café');
});
