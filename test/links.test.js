import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { catalogue, check, counterpart } from '../src/boards.js';
import { namesOf, needsValue, readLink, slug, writeLink } from '../src/guide.js';

/** @typedef {import('../src/guide.js').Firmware} Firmware */
/** @typedef {import('../src/guide.js').Setting} Setting */

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const boards = /** @type {{ id: string }[]} */ (json('firmwares.json')).map((b) => /** @type {Firmware} */ (json(`${b.id}/data.json`)));
const all = catalogue(boards);
const written = /** @type {{ keys: Record<string, string> }} */ (json('tools/link-keys.json')).keys;

/** Every setting, also those that nobody can change. @param {Firmware} fw */
const everything = (fw) => [...fw.settings, ...(fw.locked ?? [])];
/** @param {string} text */
const compact = (text) => slug(text).replaceAll('-', '');
/** Links as the pages wrote them before there were short keys. @param {Setting} s @param {string | null} value */
const longLink = (s, value) => `#${s.id}${value === null ? '' : `=${/^[\d.]+$/.test(value) ? value : slug(value)}`}`;
/** @param {Setting} s */
const values = (s) => (needsValue(s) ? [null, ...(s.options ?? ['Auto', String(s.min ?? 0), String(s.max ?? 5)])] : [null]);

test('every setting has the key of the list, and no key is there twice', () => {
  assert.equal(new Set(Object.values(written)).size, Object.keys(written).length);
  for (const fw of boards) for (const s of everything(fw)) assert.equal(s.key, written[s.id], s.id);
  for (const key of Object.values(written)) assert.match(key, /^[a-z0-9]{2,12}$/);
});

test('a key is never another name of another setting', () => {
  for (const fw of [...boards, all]) {
    for (const s of everything(fw)) {
      for (const other of everything(fw)) {
        if (other === s) continue;
        assert.notEqual(s.key, other.key, `${s.id} and ${other.id}`);
        assert.ok(![other.id, ...namesOf(other)].map(compact).includes(s.key ?? ''), `the key ${s.key} of ${s.id} is a name of ${other.id}`);
      }
    }
  }
});

test('settings that boards share have the same key', () => {
  for (const a of boards) for (const b of boards) for (const s of a.settings) assert.equal(counterpart(b, s)?.key ?? s.key, s.key, s.id);
});

test('two values of a setting never look the same in a link', () => {
  for (const fw of [...boards, all]) {
    for (const s of everything(fw)) {
      const short = s.options?.map((o) => s.short?.[o]) ?? [];
      assert.equal(new Set(short).size, short.length, s.id);
      for (const o of s.options ?? []) {
        assert.match(s.short?.[o] ?? '', /^[a-z0-9.-]+$/, `${s.id}: ${o}`);
        const clash = s.options?.find((x) => x !== o && compact(x) === compact(s.short?.[o] ?? ''));
        assert.equal(clash, undefined, `${s.id}: the short form of ${o} is the long form of ${clash}`);
      }
    }
  }
});

test('every setting and value survives a short link, a long one, a mixed one and capital letters', () => {
  for (const fw of [...boards, all]) {
    for (const s of fw.settings) {
      for (const value of values(s)) {
        const short = writeLink([{ setting: s, value }]);
        const long = longLink(s, value);
        const mixed = value === null ? short : `#${s.id}=${short.split('=')[1]}`;
        for (const hash of [short, long, mixed, short.toUpperCase(), long.toUpperCase()]) {
          const { choices, problems } = readLink(fw, hash);
          assert.deepEqual(problems, [], hash);
          assert.deepEqual(choices.map((c) => [c.setting.id, c.value]), [[s.id, value]], hash);
        }
        assert.ok(short.length <= long.length, short);
      }
    }
    for (const s of fw.locked ?? []) for (const hash of [`#${s.key}=1`, `#${s.id}=enabled`]) assert.deepEqual(readLink(fw, hash).problems.map((p) => [p.kind, p.setting?.id]), [['locked', s.id]], hash);
  }
});

test('a short link of the start page means the same on the board', () => {
  for (const fw of boards) {
    for (const s of fw.settings) {
      for (const value of values(s)) {
        const { choices } = readLink(all, writeLink([{ setting: s, value }]));
        assert.deepEqual(check(fw, choices).works.map((c) => [c.setting.id, c.value]), [[s.id, value]]);
      }
    }
  }
});

test('the links that the owner wrote down work', () => {
  const [msi] = boards.filter((b) => b.id === 'E7C81IMS.160');
  assert.ok(msi);
  /** @param {string} hash */
  const read = (hash) => readLink(msi, hash).choices.map((c) => `${c.setting.name}=${c.value}`);
  assert.deepEqual(read('#xmp=1&rebar=1'), ['Extreme Memory Profile(XMP)=Enabled', 'Re-Size BAR Support=Enabled']);
  assert.deepEqual(read('#memfreq=2933&aspmpeg=l0sl1&acpower=1&acpower=off'), ['DRAM Frequency=DDR4-2933 (22x100.00x1.33)', 'PEG0 - ASPM=ASPM L0sL1', 'Restore after AC Power Loss=Power off']);
  for (const [value, ...names] of [['Disabled', '0', 'off'], ['Enabled', '1', 'on', 'profile-1', 'Profile 1'], ['Profile 2', '2', 'profile-2']]) for (const name of names) assert.deepEqual(read(`#extreme-memory-profile-xmp=${name}`), [`Extreme Memory Profile(XMP)=${value}`], name);
  for (const hash of ['#xmp=3', '#xmp=profile', '#pkgcstate=c1', '#rebar=2']) assert.deepEqual([readLink(msi, hash).choices.length, readLink(msi, hash).problems[0]?.kind], [0, 'unknown-value'], hash);
  assert.deepEqual(read('#dram-frequency=ddr4-2933'), ['DRAM Frequency=DDR4-2933 (22x100.00x1.33)']); // the start of a value is enough, but not of a number in it
  assert.equal(readLink(msi, '#nosuchkey=1').problems[0]?.kind, 'unknown-setting');
});

test('the pages write links only with writeLink', () => {
  for (const file of readdirSync(new URL('src/', ROOT))) assert.doesNotMatch(readFileSync(new URL(`src/${file}`, ROOT), 'utf8'), /#\$\{[\w.]*setting\.id\}/, file);
});
