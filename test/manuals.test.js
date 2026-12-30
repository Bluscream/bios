import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { buildGuide, manualFor, manualForStep, readLink } from '../src/guide.js';
import { searchManual } from '../src/manual-search.js';

/**
 * @typedef {import('../src/manuals-page.js').Manual} Manual
 * @typedef {import('../src/manuals-page.js').FullManual} FullManual
 * @typedef {import('../src/guide.js').Firmware} Firmware
 */

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const list = /** @type {Manual[]} */ (json('manuals/index.json'));
const manuals = new Map(list.map((m) => [m.id, /** @type {FullManual} */ (json(`manuals/${m.id}.json`))]));
const boards = /** @type {{ id: string }[]} */ (json('firmwares.json')).map((e) => /** @type {Firmware} */ ({ ...json(`${e.id}/data.json`), manual: json(`${e.id}/manual.json`) }));
const [fw] = boards;
assert.ok(fw);

test('the list has every PDF, and nothing else', () => {
  const files = readdirSync(new URL('manuals/', ROOT)).filter((f) => f.endsWith('.pdf')).map((f) => f.slice(0, -4));
  assert.deepEqual(list.map((m) => m.id).sort(), files.sort());
});

test('every manual is complete: file, page pictures, text and chapters', () => {
  for (const m of list) {
    const file = new URL(`manuals/${m.id}.pdf`, ROOT);
    assert.equal(statSync(file).size, m.bytes, m.id);
    assert.equal(readFileSync(file).subarray(0, 5).toString(), '%PDF-', m.id);
    assert.ok(m.source.startsWith('https://') && m.source.endsWith(`${m.id}.pdf`));
    for (const c of m.chapters) assert.ok(c.title && c.page >= 1 && c.page <= m.pages, `${m.id}: ${c.title}`);
    for (const id of m.firmwares) assert.ok(boards.some((b) => b.id === id), id);
    const full = manuals.get(m.id);
    assert.equal(full?.text.length, m.pages);
    for (let page = 1; page <= m.pages; page++) assert.ok(existsSync(new URL(`manuals/${m.id}/${String(page).padStart(3, '0')}.webp`, ROOT)), `${m.id}: ${page}`);
    for (const s of full?.sections ?? []) assert.ok(s.top >= 0 && s.bottom > s.top && s.bottom <= 1.01 && s.page <= m.pages, `${m.id}: ${s.title} on ${s.page}`);
  }
});

test('boards link to sections that exist', () => {
  for (const board of boards) {
    for (const [topic, refs] of Object.entries(board.manual ?? {})) {
      assert.equal(new Set(refs.map((r) => r.lang)).size, refs.length, topic);
      for (const r of refs) assert.ok(manuals.get(r.manual)?.sections.some((s) => s.page === r.page && s.title === r.title && s.top === r.top), `${topic}: ${r.title}`);
    }
  }
});

/** @param {string} id */
const refs = (id) => { const s = fw.settings.find((x) => x.id === id); assert.ok(s, id); return manualFor(fw, s); };

test('a setting has its own section in all languages, its menu, or none', () => {
  assert.deepEqual(refs('extreme-memory-profile-xmp').map((r) => [r.lang, r.page]), [['en', 53], ['de', 89], ['fr', 129], ['ru', 169]]);
  assert.match(refs('re-size-bar-support')[0]?.title ?? '', /PCIe/);
  assert.match(refs('hyper-threading')[0]?.title ?? '', /Advanced CPU Configuration/);
  assert.equal(refs('secure-boot').length, 0);
});

test('the steps of a guide open the fitting sections', () => {
  const steps = buildGuide(fw, readLink(fw, '#xmp=on').choices, true).map((s) => [s.kind, manualForStep(fw, s)[0]?.title ?? '']);
  /** @param {string} kind */
  const of = (kind) => steps.find(([k]) => k === kind)?.[1];
  assert.equal(of('enter'), 'Entering BIOS Setup');
  assert.equal(of('mode'), 'Function key');
  assert.equal(of('open'), 'OC Menu');
  assert.match(of('pick') ?? '', /^Extreme Memory Profile/);
  assert.match(of('done') ?? '', /^JBAT1/);
});

test('the search finds titles first, then text, without accents', () => {
  const en = manuals.get('E7C81v1.2');
  const euro = manuals.get('M7C81v1.2-EURO');
  assert.ok(en && euro);
  assert.match(searchManual(en.sections, en.text, 'xmp')[0]?.title ?? '', /XMP/);
  assert.ok(searchManual(en.sections, en.text, 'bitlocker nothing').length === 0);
  assert.ok(searchManual(euro.sections, euro.text, 'reinitialiser bios').some((h) => h.page === 115));
  assert.ok(searchManual(en.sections, en.text, 'torx screw heatsink').every((h) => h.snippet));
});
