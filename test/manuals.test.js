import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { manualPage } from '../src/guide.js';

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const manuals = /** @type {import('../src/manuals-page.js').Manual[]} */ (json('manuals/manuals.json'));
const boards = /** @type {{ id: string }[]} */ (json('firmwares.json')).map((e) => /** @type {import('../src/guide.js').Firmware} */ (json(`${e.id}/data.json`)));

test('every manual is there, complete, and its chapters exist', () => {
  for (const m of manuals) {
    const file = new URL(`manuals/${m.id}.pdf`, ROOT);
    assert.equal(statSync(file).size, m.bytes, m.id);
    assert.equal(readFileSync(file).subarray(0, 5).toString(), '%PDF-', m.id);
    assert.ok(m.source.startsWith('https://') && m.source.endsWith(`${m.id}.pdf`));
    for (const c of m.chapters) assert.ok(c.title && c.page >= 1 && c.page <= m.pages, `${m.id}: ${c.title}`);
    for (const id of m.firmwares) assert.ok(boards.some((b) => b.id === id), id);
  }
});

test('boards link to pages that exist', () => {
  for (const fw of boards) {
    if (!fw.manual) continue;
    const manual = manuals.find((m) => m.id === fw.manual?.id);
    assert.ok(manual, fw.id);
    for (const page of [fw.manual.enter, fw.manual.clearCmos, ...fw.settings.map((s) => manualPage(fw, s) ?? 1)]) assert.ok(page >= 1 && page <= manual.pages, `${fw.id}: ${page}`);
  }
});

test('a setting has its own page, the page of its menu, or none', () => {
  const [fw] = boards;
  assert.ok(fw);
  /** @param {string} id */
  const page = (id) => { const s = fw.settings.find((x) => x.id === id); assert.ok(s, id); return manualPage(fw, s); };
  assert.equal(page('extreme-memory-profile-xmp'), 53);
  assert.equal(page('re-size-bar-support'), 50);
  assert.equal(page('hyper-threading'), 52);
  assert.equal(page('secure-boot'), null);
});
