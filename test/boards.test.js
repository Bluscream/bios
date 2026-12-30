import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { catalogue, check } from '../src/boards.js';
import { findSettings, readLink, search } from '../src/guide.js';

/** @typedef {import('../src/guide.js').Firmware} Firmware */

const msi = /** @type {Firmware} */ (JSON.parse(readFileSync(new URL('../E7C81IMS.160/data.json', import.meta.url), 'utf8')));

/** A made-up board of another maker: other names, fewer values, one line that cannot be changed. @type {Firmware} */
const other = {
  id: 'OTHER.1', vendor: 'Other', board: 'Other board', boardCode: 'X', biosDate: '2025-01-01', enterKey: 'F2', images: {}, risks: {},
  menus: { tweaker: { name: 'Tweaker', parent: null, images: [], back: [0, 0, 0, 0] } },
  settings: [
    { id: 'ai-overclock-tuner', name: 'Ai Overclock Tuner', menu: 'tweaker', kind: 'choice', options: ['Auto', 'XMP I'], at: [], aliases: ['xmp', 'docp'], valueAliases: { 'XMP I': ['enabled'], Auto: ['disabled'] } },
    { id: 'game-boost', name: 'Game Boost', menu: 'tweaker', kind: 'choice', options: ['Disabled', 'Enabled'], at: [] },
    { id: 'fast-boot', name: 'Fast Boot', menu: 'tweaker', kind: 'choice', options: ['Enabled'], at: [] },
    { id: 'aura', name: 'Aura', menu: 'tweaker', kind: 'choice', options: ['On', 'Off'], at: [] },
  ],
  locked: [{ id: 'secure-boot', name: 'Secure Boot', menu: 'tweaker', kind: 'choice', options: ['Enabled', 'Disabled'], at: [], state: 'unsupported' }],
};
const boards = [msi, other];
const all = catalogue(boards);

/** @param {string} hash */
function choices(hash) {
  const read = readLink(all, hash);
  assert.deepEqual(read.problems, [], hash);
  return read.choices;
}

test('every setting of a board is found again on that board', () => {
  const own = catalogue([msi]);
  assert.equal(own.settings.length, msi.settings.length + (msi.locked?.length ?? 0));
  for (const setting of own.settings) {
    const value = setting.options?.[0] ?? (setting.kind === 'action' || setting.kind === 'pick' ? null : 'Auto');
    const { works, fails } = check(msi, [{ setting, value }]);
    if (setting.state) assert.equal(fails[0]?.reason, setting.state, setting.id);
    else assert.equal(works[0]?.setting.id, setting.id);
  }
});

test('one setting with two names is listed once and known by both', () => {
  assert.equal(findSettings(all, 'xmp').length, 1);
  assert.equal(findSettings(all, 'docp')[0]?.id, 'extreme-memory-profile-xmp');
  const picked = choices('#docp=enabled');
  assert.equal(check(msi, picked).works[0]?.setting.name, msi.settings.find((s) => s.id === 'extreme-memory-profile-xmp')?.name);
  assert.deepEqual(check(other, picked).works.map((c) => [c.setting.id, c.value]), [['ai-overclock-tuner', 'XMP I']]);
});

test('a setting that one board can change is not marked as locked', () => {
  const picked = choices('#game-boost=enabled');
  assert.equal(picked[0]?.setting.state, undefined);
  assert.equal(check(msi, picked).fails[0]?.reason, 'hidden');
  assert.equal(check(other, picked).works.length, 1);
});

test('the reason says why a board cannot do it', () => {
  assert.equal(check(other, choices('#secure-boot=enabled')).fails[0]?.reason, 'unsupported');
  assert.equal(check(other, choices('#fast-boot=disabled')).fails[0]?.reason, 'no-value');
  assert.equal(check(msi, choices('#aura=on')).fails[0]?.reason, 'unknown');
});

test('without a wanted value a board fits if it can change the setting at all', () => {
  assert.deepEqual(check(other, choices('#fast-boot')).works.map((c) => [c.setting.id, c.value]), [['fast-boot', null]]); // it only has Enabled, which is enough
  assert.equal(check(other, choices('#fast-boot=disabled')).fails[0]?.reason, 'no-value');
  assert.deepEqual(check(msi, choices('#docp')).works.map((c) => [c.setting.id, c.value]), [['extreme-memory-profile-xmp', null]]);
  assert.deepEqual(check(other, choices('#docp')).works.map((c) => [c.setting.id, c.value]), [['ai-overclock-tuner', null]]);
  assert.equal(check(msi, choices('#game-boost')).fails[0]?.reason, 'hidden'); // not changeable stays not changeable
  assert.equal(check(other, choices('#secure-boot')).fails[0]?.reason, 'unsupported');
  assert.equal(check(msi, choices('#aura')).fails[0]?.reason, 'unknown');
});

test('a board can do a part of what was chosen', () => {
  const { works, fails } = check(other, choices('#xmp=enabled&secure-boot=enabled'));
  assert.deepEqual([works.length, fails.length], [1, 1]);
});

test('the lists of the boards stay as they were', () => {
  assert.equal(msi.settings.find((s) => s.id === 'extreme-memory-profile-xmp')?.aliases?.includes('docp'), false);
  assert.equal(other.settings.length, 4);
});

test('a hidden setting in a link of a board is explained', () => {
  const [problem] = readLink(msi, '#game-boost=enabled').problems;
  assert.equal(problem?.kind, 'locked');
  assert.equal(problem?.setting?.state, 'hidden');
});

test('names from AMD boards open the matching setting', () => {
  /** @type {[string, string][]} */
  const wanted = [['expo', 'extreme-memory-profile-xmp'], ['d.o.c.p.', 'extreme-memory-profile-xmp'], ['svm-mode', 'intel-virtualization-tech'], ['smt', 'hyper-threading'], ['ftpm', 'security-device-support'], ['iommu', 'intel-vt-d-tech'], ['sam', 're-size-bar-support'], ['core performance boost', 'intel-turbo-boost']];
  for (const [name, id] of wanted) {
    assert.deepEqual(findSettings(all, name).map((s) => s.id), [id], name);
    assert.deepEqual(findSettings(msi, name).map((s) => s.id), [id], name);
  }
});

test('names that are only similar are found by the search, but never by a link', () => {
  assert.ok(search(msi, 'soc voltage').some((s) => s.id === 'cpu-sa-voltage'));
  assert.equal(findSettings(msi, 'soc voltage').length, 0);
  assert.equal(findSettings(msi, 'ppt').length, 0);
});

test('on and off work for settings with named profiles', () => {
  assert.equal(readLink(msi, '#expo=on').choices[0]?.value, 'Profile 1');
  assert.equal(readLink(msi, '#xmp=off').choices[0]?.value, 'Disabled');
});
