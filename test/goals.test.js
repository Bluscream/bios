import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { catalogue } from '../src/boards.js';
import { GOALS, TOUCHES_BITLOCKER, buildGoal, goalLink, onBoard, readGoal, searchGoals } from '../src/goals.js';
import { closeUp, namesOf, readLink, slug } from '../src/guide.js';
import { LANGUAGES, setLanguage } from '../src/i18n.js';

/** @typedef {import('../src/guide.js').Firmware} Firmware */

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const boards = /** @type {{ id: string }[]} */ (json('firmwares.json')).map((b) => /** @type {Firmware} */ (json(`${b.id}/data.json`)));
const msi = /** @type {Firmware} */ (boards.find((b) => b.id === 'E7C81IMS.160'));
/** @param {string} id */
const goal = (id) => { const { goal: found } = readGoal(`#goal=${id}`) ?? {}; assert.ok(found, id); return found; };

afterEach(() => setLanguage('en', {}));

test('every goal gives a whole guide on every board, or says what is missing', () => {
  for (const fw of boards) {
    for (const g of GOALS) {
      if (onBoard(fw, g).missing.length) continue;
      for (const byMenu of [false, true]) {
        const steps = buildGoal(fw, g, byMenu);
        assert.equal(steps[0]?.kind, 'goal');
        assert.equal(steps.at(-1)?.kind, 'done');
        const sets = onBoard(fw, g).parts.filter((p) => 'choices' in p);
        for (const kind of ['enter', 'save']) assert.equal(steps.filter((s) => s.kind === kind).length, sets.length, `${g.id}: one ${kind} for every part`);
        assert.equal(steps.at(-2)?.kind, 'look', `${g.id} ends with a look at the result`);
        for (const step of steps) {
          assert.ok(step.text && !/undefined|null|\{(?!current\})\w+\}/.test(step.text + step.notes.join(' ')), g.id);
          if (!step.image) continue;
          const image = fw.images[step.image];
          assert.ok(image && step.box, `${g.id}: ${step.image}`);
          const [x, y, w, h] = step.box;
          const close = closeUp(step.box, image, step.row);
          assert.ok(x >= 0 && x + w <= image.w && y >= close.y && y + h <= close.y + close.h, `${g.id}: ${step.text}`);
        }
      }
    }
  }
  assert.ok(GOALS.length <= 8);
  for (const g of GOALS) assert.deepEqual(onBoard(msi, g).missing, [], `${g.id} works on the first board`);
});

test('a goal that touches the TPM, Secure Boot or CSM asks for the BitLocker key before anything else', () => {
  for (const fw of boards) {
    for (const g of GOALS) {
      const touches = g.phases.some((p) => 'set' in p && p.set.some((i) => TOUCHES_BITLOCKER.includes(i.key)));
      const [, second] = buildGoal(fw, g);
      assert.equal(second?.kind === 'warn' && /BitLocker.*recovery key/.test(second.notes[g.danger ? 1 : 0] ?? ''), touches || Boolean(g.bitlocker), g.id);
      if (g.danger) assert.match(second?.notes[0] ?? '', /^This can leave Windows unable to start/, g.id);
      if (g.phases.some((p) => 'set' in p && p.set.some((i) => i.key === 'csm')) && g.id !== 'uefi') {
        assert.match(second?.notes.join(' ') ?? '', /msinfo32.*BIOS Mode.*Legacy.*stop here.*Switch Windows from BIOS to UEFI/, g.id);
        assert.equal(second?.link?.href, '#goal=uefi', g.id);
      }
    }
  }
});

test('the goals go through the settings in the right order', () => {
  /** @param {string} id */
  const parts = (id) => onBoard(msi, goal(id)).parts.map((p) => ('choices' in p ? p.choices.map((c) => `${c.setting.key}=${c.value}`).join(' ') : 'boot' in p ? 'boot' : 'look'));
  assert.deepEqual(parts('gaming'), ['csm=UEFI rebar=Enabled', 'look', 'xmp=Enabled', 'look']); // Above 4G is locked by Resizable BAR on this board
  assert.deepEqual(parts('cpu'), ['turbo=Enabled cooler=null', 'look']);
  assert.deepEqual(parts('anticheat'), ['csm=UEFI tpm=Enabled tpmdevice=fTPM 2.0', 'look', 'sb=Enabled sbmode=Standard', 'look']);
  assert.deepEqual(parts('usbboot'), ['boot', 'sb=Disabled', 'boot', 'look', 'sb=Enabled', 'look']);
  assert.deepEqual(parts('uefi'), ['look', 'look', 'csm=UEFI', 'look', 'look']);
  assert.deepEqual(parts('ahci'), ['look', 'sata=AHCI Mode optane=Disabled', 'look', 'look']);
  assert.deepEqual(parts('wake'), ['erp=Disabled wakeby=BIOS wakepcie=Enabled wakelan=Enabled', 'look']);
  assert.deepEqual(parts('vm'), ['vtx=Enabled', 'look']);
});

test('the processor goal promises no overclocking and touches no voltage', () => {
  const steps = buildGoal(msi, goal('cpu'));
  const text = steps.flatMap((s) => [s.text, ...s.notes]).join(' ');
  assert.match(text, /can not overclock the processor/);
  assert.match(text, /one step at a time/);
  for (const s of steps) assert.doesNotMatch(s.choice?.setting.key ?? '', /^(v[a-z]+|liteload|llc|cpuratio)$/);
});

test('Windows is prepared before the BIOS is changed, and the commands are the ones of Microsoft', () => {
  /** @param {string} id */
  const text = (id) => buildGoal(msi, goal(id)).map((s) => `${s.kind}: ${s.notes.join(' ')}`);
  /** @param {string[]} steps @param {RegExp} what */
  const at = (steps, what) => { const n = steps.findIndex((s) => what.test(s)); assert.ok(n >= 0, String(what)); return n; };
  const uefi = text('uefi');
  const ahci = text('ahci');
  assert.ok(at(uefi, /mbr2gpt \/validate \/allowFullOS/) < at(uefi, /mbr2gpt \/convert \/allowFullOS/) && at(uefi, /mbr2gpt \/convert/) < at(uefi, /^enter/));
  assert.ok(at(ahci, /bcdedit \/set \{current\} safeboot minimal/) < at(ahci, /^enter/) && at(ahci, /^save/) < at(ahci, /bcdedit \/deletevalue \{current\} safeboot/));
  assert.match(uefi.join(' '), /CSM on again does not help/);
});

test('a board that lacks a setting says which one, and does without the optional ones', () => {
  const poor = { ...msi, settings: msi.settings.filter((s) => !['csm', 'sb', 'cooler', 'tpmdevice'].includes(s.key ?? '')) };
  assert.deepEqual(onBoard(poor, goal('anticheat')).missing.map((i) => i.name), ['Secure Boot']);
  assert.deepEqual(onBoard(poor, goal('cpu')).missing.map((i) => i.name), ['CPU Cooler Tuning']);
  assert.deepEqual(onBoard(poor, goal('gaming')).missing, []);
});

test('the boot menu has a step for the key and one for the list, with and without a picture', () => {
  /** @param {Firmware} fw */
  const steps = (fw) => buildGoal(fw, goal('usbboot')).filter((s) => s.kind === 'bootmenu' || s.kind === 'bootpick');
  assert.deepEqual(steps(msi).map((s) => [s.kind, s.image]), [['bootmenu', undefined], ['bootpick', 'boot-menu'], ['bootmenu', undefined], ['bootpick', 'boot-menu']]);
  assert.deepEqual(steps(msi)[0]?.keys, ['F11']);
  assert.match(steps(msi)[1]?.notes.join(' ') ?? '', /name of your stick.*UEFI:.*No USB stick was plugged in/);
  const { bootKey, bootMenu, ...without } = msi;
  assert.ok(bootKey && bootMenu);
  assert.match(steps(without)[0]?.text ?? '', /The manual of the board names the key/);
  assert.equal(steps(without)[1]?.image, undefined);
  assert.doesNotMatch(steps(without)[1]?.notes.join(' ') ?? '', /plugged in/);
});

test('links to goals never collide with links to settings', () => {
  assert.equal(new Set(GOALS.map((g) => g.id)).size, GOALS.length);
  for (const fw of [...boards, catalogue(boards)]) for (const s of [...fw.settings, ...(fw.locked ?? [])]) for (const name of [s.key ?? '', s.id, ...namesOf(s)]) assert.notEqual(slug(name), 'goal', s.id);
  for (const g of GOALS) for (const link of [goalLink(g), goalLink(g).toUpperCase(), `${goalLink(g)}&xmp=1`]) assert.equal(readGoal(link)?.goal, g, link);
  for (const link of ['', '#', '#xmp=1', '#goal', '#mygoal=1']) assert.equal(readGoal(link), null, link);
  assert.deepEqual(readGoal('#goal=__proto__'), { goal: undefined, input: '__proto__' });
  assert.equal(readLink(msi, '#xmp=1&rebar=1').choices.length, 2);
});

test('the search finds goals by common words', () => {
  for (const [query, id] of [['valorant', 'anticheat'], ['expo', 'gaming'], ['overclock', 'cpu'], ['f11', 'usbboot'], ['wol', 'wake'], ['mbr2gpt', 'uefi'], ['ide', 'ahci'], ['docker', 'vm']]) assert.ok(searchGoals(query ?? '').some((g) => g.id === id), query);
  assert.equal(searchGoals('').length, GOALS.length);
  assert.equal(searchGoals('zzzz').length, 0);
});

test('goals have the same steps in every language', () => {
  for (const g of GOALS) {
    setLanguage('en', {});
    const english = buildGoal(msi, g).map((s) => [s.kind, s.image, s.notes.length]);
    for (const l of Object.keys(LANGUAGES).filter((x) => x !== 'en')) {
      setLanguage(l, json(`lang/${l}.json`));
      assert.deepEqual(buildGoal(msi, g).map((s) => [s.kind, s.image, s.notes.length]), english, `${l}: ${g.id}`);
    }
  }
});
