import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { buildGuide, readLink, search } from '../src/guide.js';
import { LANGUAGES, setLanguage, t } from '../src/i18n.js';

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const boards = /** @type {{ id: string }[]} */ (JSON.parse(read('firmwares.json')));
const languages = Object.keys(LANGUAGES).filter((l) => l !== 'en');
/** @param {string} l @returns {Record<string, string>} */
const words = (l) => JSON.parse(read(`lang/${l}.json`));

/** Every English text that the pages can show. */
function texts() {
  const found = new Set();
  for (const file of readdirSync(new URL('src/', ROOT))) {
    for (const m of read(`src/${file}`).matchAll(/(?<![\w.])t\((?:[\w.]+ \?\? )?'((?:[^'\\]|\\.)+)'/g)) found.add(m[1]?.replaceAll("\\'", "'"));
  }
  for (const page of ['index.html', 'manuals/index.html', ...boards.map((b) => `${b.id}/index.html`)]) for (const m of read(page).matchAll(/data-t>([^<]+)</g)) found.add(m[1]);
  for (const b of boards) {
    const fw = /** @type {import('../src/guide.js').Firmware} */ (JSON.parse(read(`${b.id}/data.json`)));
    for (const s of [...fw.settings, ...(fw.locked ?? [])]) for (const text of [s.about, s.note, s.after]) if (text) found.add(text);
    for (const s of fw.settings) for (const b of Object.values(s.button ?? {})) for (const p of [b, ...(b.check ? [b.check] : [])]) for (const text of [p.text, ...p.notes]) found.add(text);
    if (fw.bootMenu?.note) found.add(fw.bootMenu.note);
    for (const text of [...Object.values(fw.risks), ...Object.values(fw.goals ?? {}).flat()]) found.add(text);
  }
  for (const m of /** @type {{ title: string }[]} */ (JSON.parse(read('manuals/index.json')))) found.add(m.title);
  return found;
}

afterEach(() => setLanguage('en', {}));

test('every language has every text, with the same values and bold marks', () => {
  const all = texts();
  assert.ok(all.size > 200);
  for (const l of languages) {
    assert.ok(existsSync(new URL(`lang/${l}.json`, ROOT)), l);
    const own = words(l);
    assert.deepEqual([...all].filter((k) => !own[k]), [], `${l}: missing`);
    assert.deepEqual(Object.keys(own).filter((k) => !all.has(k)), [], `${l}: not used any more`);
    for (const [key, value] of Object.entries(own)) {
      assert.deepEqual((value.match(/\{\w+\}/g) ?? []).sort(), (key.match(/\{\w+\}/g) ?? []).sort(), `${l}: ${key}`);
      assert.equal(value.split('**').length, key.split('**').length, `${l}: ${key}`);
    }
  }
});

test('a guide has the same steps in every language, and keeps the names of the BIOS', () => {
  for (const b of boards) {
    const fw = JSON.parse(read(`${b.id}/data.json`));
    const { choices } = readLink(fw, '#xmp=on&fast-boot=off&intel-virtualization-tech=on&network-stack&cpu-ratio&ez-led-control&cpu-fan1-fan-type');
    const english = buildGuide(fw, choices);
    for (const l of languages) {
      setLanguage(l, words(l));
      const steps = buildGuide(fw, choices);
      assert.deepEqual(steps.map((s) => [s.kind, s.image, s.box]), english.map((s) => [s.kind, s.image, s.box]), l);
      assert.ok(steps.some((s) => s.text.includes('**Fast Boot**')), l);
      for (const s of steps) assert.ok(!/\{\w+\}/.test(s.text + s.notes.join(' ')), `${l}: ${s.text}`);
    }
  }
});

test('the search also finds translated descriptions, and a missing text stays English', () => {
  const fw = JSON.parse(read(`${boards[0]?.id}/data.json`));
  setLanguage('de', words('de'));
  assert.ok(search(fw, 'Grafikspeicher').some((s) => s.id === 're-size-bar-support'));
  setLanguage('ru', words('ru'));
  assert.ok(search(fw, 'видеопамяти').some((s) => s.id === 're-size-bar-support'));
  assert.equal(t('Not translated {n}', { n: 3 }), 'Not translated 3');
});

test('the key that opens the BIOS is named as the keyboards of the language print it', () => {
  const fw = JSON.parse(read(`${boards[0]?.id}/data.json`));
  /** @param {import('../src/guide.js').Firmware} board */
  const enter = (board) => buildGuide(board, readLink(board, '#fast-boot=off').choices).find((s) => s.kind === 'enter')?.text ?? '';
  assert.match(enter(fw), /\*\*Delete\*\*/);
  setLanguage('de', words('de'));
  assert.match(enter(fw), /\*\*Entf\*\*/);
  assert.match(enter({ ...fw, enterKey: 'F2' }), /\*\*F2\*\*/);
  assert.doesNotMatch(enter({ ...fw, enterKey: 'F2' }), /Entf/); // the name of one key must not be fixed in a text for all boards
});
