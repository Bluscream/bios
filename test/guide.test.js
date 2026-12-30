import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { buildGuide, closeUp, coverage, findSettings, menuPath, needsValue, readLink, search, slug, suggest, writeLink } from '../src/guide.js';

/** @typedef {import('../src/guide.js').Firmware} Firmware */

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const json = (path) => JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));
const entries = /** @type {{ id: string, board: string }[]} */ (json('firmwares.json'));
const fw = /** @type {Firmware} */ (json('E7C81IMS.160/data.json'));

/** @param {string} hash */
function guide(hash) {
  const { choices, problems } = readLink(fw, hash);
  assert.deepEqual(problems, [], hash);
  return buildGuide(fw, choices);
}

/** Every value that the page offers for a setting; null is the link without a value. @param {Firmware} f @param {import('../src/guide.js').Setting} s */
const offered = (f, s) => (needsValue(s) ? [null, ...(s.options ?? ['Auto', String(s.max ?? 0.05)])] : [null]).map((value) => ({ hash: writeLink([{ setting: s, value }]), value, f }));

for (const entry of entries) {
  const f = /** @type {Firmware} */ (json(`${entry.id}/data.json`));

  test(`${entry.id}: every offered link gives a guide with valid steps`, () => {
    const counts = { full: 0, 'list-drawn': 0, 'path-only': 0 };
    let links = 0;
    for (const s of f.settings) {
      const seen = [];
      for (const { hash, value } of offered(f, s)) {
        links++;
        const { choices, problems } = readLink(f, hash);
        assert.deepEqual(problems, [], hash);
        assert.equal(choices.length, 1, hash);
        assert.equal(choices[0]?.setting, s, hash);
        assert.equal(choices[0]?.value, value, hash);
        for (const steps of [buildGuide(f, choices), ...(s.button ? [buildGuide(f, choices, true)] : [])]) {
        assert.equal(steps.at(-1)?.kind, 'done');
        assert.equal(steps.some((x) => x.kind === 'warn'), Boolean(s.risk), `${hash}: warning`);
        assert.equal(steps[s.risk ? 1 : 0]?.kind, 'enter');
        for (const step of steps) {
          assert.ok(step.text, hash);
          if (step.image) {
            assert.ok(step.box, `${hash}: no highlight`);
            const image = f.images[step.image];
            assert.ok(image, `${hash}: ${step.image}`);
            const [x, y, w, h] = step.box;
            assert.ok(x >= 0 && y >= 0 && w > 10 && h > 10 && x + w <= image.w && y + h <= image.h, `${hash}: highlight outside ${step.image}`);
            const close = closeUp(step.box, image, step.row);
            if (step.row !== undefined) assert.ok(step.row >= close.x && x + w <= close.x + close.w, `${hash}: the name and the field are not both in the close-up`);
            assert.ok(y >= close.y && y + h <= close.y + close.h && x >= close.x && x < close.x + close.w - 100, `${hash}: highlight outside the close-up`);
          } else if (step.drawing && step.kind === 'value' && value === null) { // the list of a link without a value: every option, none marked
            assert.equal(step.drawing.target, -1, hash);
            assert.deepEqual(step.drawing.rows.map((r) => r.name), s.options, hash);
          } else if (step.drawing) {
            assert.ok(step.drawing.rows[step.drawing.target], `${hash}: nothing marked in the drawing`);
            assert.equal(step.drawing.rows[step.drawing.target]?.name, step.target);
          } else assert.ok(['warn', 'enter', 'question', 'done'].includes(step.kind), `${hash}: ${step.kind} shows nothing`);
          if (value === null) assert.doesNotMatch(step.text + step.notes.join(' '), /\*\*\*\*|undefined|null|Does it already show/, hash);
        }
        seen.push(coverage(steps));
        }
      }
      const worst = seen.includes('path-only') ? 'path-only' : seen.includes('list-drawn') ? 'list-drawn' : 'full';
      counts[worst]++;
    }
    console.log(`${entry.id}: ${f.settings.length} settings, ${links} links,`, counts);
  });

  test(`${entry.id}: pictures exist, are all used and small`, () => {
    const files = readdirSync(new URL(`${entry.id}/img/`, ROOT));
    const used = Object.values(f.images).map((i) => i.src.replace('img/', ''));
    assert.deepEqual([...files].sort(), [...used].sort());
    for (const image of Object.values(f.images)) {
      const url = new URL(`${entry.id}/${image.src}`, ROOT);
      assert.ok(existsSync(url) && statSync(url).size < 200_000, image.src);
    }
    assert.ok(existsSync(new URL(`${entry.id}/index.html`, ROOT)));
  });

  test(`${entry.id}: ids are unique and stay readable`, () => {
    const ids = f.settings.map((s) => s.id.replaceAll(/[.-]/g, ''));
    assert.equal(new Set(ids).size, ids.length);
    for (const s of f.settings) {
      assert.match(s.id, /^([a-z0-9-]+\.)?[a-z0-9-]+$/);
      assert.ok(s.id.endsWith(slug(s.name)), s.id);
      if (s.risk) assert.ok(f.risks[s.risk], s.risk);
      if (s.needs) assert.ok(findSettings(f, s.needs.id)[0]?.options?.includes(s.needs.value), s.id);
    }
  });

  test(`${entry.id}: no private data in the text`, () => {
    assert.doesNotMatch(readFileSync(new URL(`${entry.id}/data.json`, ROOT), 'utf8'), /[0-9a-f]{8}-[0-9a-f]{4}-|([0-9a-f]{2}:){5}|lexar|intenso|fedora|limine|CT1000|serial number/i);
  });
}

test('the examples of the owner work', () => {
  assert.deepEqual(guide('#fast-boot=disabled').map((s) => s.target ?? s.kind), ['enter', 'F7', 'Settings', 'Boot', 'Fast Boot', 'Disabled', 'Yes', 'done']);
  assert.equal(coverage(guide('#network-stack=enabled')), 'full');
  assert.ok(guide('#re-size-bar-support=enabled').some((s) => s.image === 'pcie'));
  assert.ok(guide('#extreme-memory-profile-xmp=enabled').some((s) => s.kind === 'press'));
});

test('names and values are forgiving', () => {
  const same = ['#fast-boot=disabled', '#Fast Boot=Disabled', '#Fast%20Boot=[Disabled]', '#FAST_BOOT=off', '#fastboot=disable', '#settings-boot-fast-boot=disabled', '#boot.fast-boot=no'];
  for (const hash of same) assert.equal(writeLink(readLink(fw, hash).choices), '#fastboot=0', hash);
  assert.equal(writeLink(readLink(fw, '#Re-Size BAR Support=Enabled&Extreme Memory Profile(XMP)=Enabled').choices), '#rebar=1&xmp=1');
  assert.equal(writeLink(readLink(fw, '#PCIe/PCI Sub-system Settings/Re-Size BAR Support=Enabled').choices), '#rebar=1');
  assert.equal(writeLink(readLink(fw, '#sata-mode=ahci&tCL=16&dram voltage=1.35V').choices), '#sata=ahci&tcl=16&vdram=1.35');
  assert.equal(readLink(fw, '#cpu-core-voltage-offset-mode=-').choices[0]?.value, '-');
  assert.equal(readLink(fw, '#%=1').problems[0]?.kind, 'unknown-setting');
});

test('a combined link shares the way and saves once', () => {
  const steps = guide('#network-stack=enabled&fast-boot=disabled&re-size-bar-support=enabled&extreme-memory-profile-xmp=enabled&ipv4-pxe-support=enabled');
  assert.equal(steps.filter((s) => s.kind === 'save').length, 1);
  assert.equal(steps.filter((s) => s.kind === 'enter').length, 1);
  const opened = steps.filter((s) => s.kind === 'open').map((s) => s.target);
  assert.equal(new Set(opened).size, opened.length, 'no menu is opened twice');
  assert.deepEqual(steps.filter((s) => s.kind === 'back').map((s) => s.keys.length), [1, 2]);
  assert.deepEqual(steps.filter((s) => s.kind === 'pick').map((s) => s.target), ['Re-Size BAR Support', 'Network stack', 'Ipv4 PXE Support', 'Fast Boot']);
  assert.ok(steps.findIndex((s) => s.kind === 'press') < steps.findIndex((s) => s.kind === 'open')); // the big button in EZ Mode comes first
});

test('every pair of neighbouring menus can be combined', () => {
  const firsts = Object.keys(fw.menus).flatMap((m) => fw.settings.find((s) => s.menu === m && s.kind !== 'action') ?? []);
  for (const a of firsts) {
    for (const b of firsts) {
      if (a === b) continue;
      /** @param {import('../src/guide.js').Setting} s */ const pick = (s) => ({ setting: s, value: s.options?.[0] ?? (needsValue(s) ? 'Auto' : null) });
      const steps = buildGuide(fw, [pick(a), pick(b)]);
      /** @type {string[]} */ let at = [];
      for (const step of steps) { // walk along and check that every step starts where the last one ended
        if (step.kind === 'back') at = at.slice(0, at.length - step.keys.length);
        else if (step.kind === 'open') {
          const id = Object.keys(fw.menus).find((m) => fw.menus[m]?.name === step.target && (fw.menus[m]?.parent === (at.at(-1) ?? null) || fw.menus[m]?.parent === null)) ?? '';
          at = menuPath(fw, id);
        } else if (step.kind === 'pick' || step.kind === 'type') assert.equal(at.at(-1), step.choice?.setting.menu, `${a.id} + ${b.id}`);
      }
    }
  }
});

test('a needed setting comes first', () => {
  const steps = guide('#above-4g-memory-crypto-currency-mining=disabled&re-size-bar-support=disabled');
  assert.deepEqual(steps.filter((s) => s.kind === 'pick').map((s) => s.target), ['Re-Size BAR Support', 'Above 4G memory/Crypto Currency mining']);
});

test('unknown names and values give suggestions', () => {
  const { choices, problems: [wrongName, wrongValue, ...more] } = readLink(fw, '#fast-bot=disabled&fast-boot=purple&secure-boot');
  assert.equal(wrongName?.kind, 'unknown-setting');
  assert.ok(wrongName?.suggestions.some((s) => s.id === 'fast-boot'));
  assert.equal(wrongValue?.kind, 'unknown-value');
  assert.deepEqual(more, []); // a setting without a value is no problem
  assert.deepEqual(choices.map((c) => [c.setting.id, c.value]), [['secure-boot', null]]);
  assert.equal(suggest(fw, 'qqqqzzzz').length, 0);
  assert.equal(readLink(fw, '#tcl=99999').problems[0]?.kind, 'unknown-value');
});

test('the same name in two menus asks which one', () => {
  const [problem] = readLink(fw, '#Boot Option #1=UEFI USB Key').problems;
  assert.equal(problem?.kind, 'ambiguous');
  assert.deepEqual(problem?.suggestions.map((s) => s.id), ['boot.boot-option-1', 'hdd-order.boot-option-1']);
  assert.equal(readLink(fw, '#boot.boot-option-1=uefi-usb-key').choices.length, 1);
});

test('actions are not mixed with other settings', () => {
  const { choices, problems } = readLink(fw, '#restore-defaults&fast-boot=disabled');
  assert.deepEqual(choices.map((c) => c.setting.id), ['fast-boot']);
  assert.equal(problems[0]?.kind, 'alone');
});

test('a link without a value shows the way and what can be chosen', () => {
  for (const hash of ['#extreme-memory-profile-xmp', '#xmp', '#Extreme Memory Profile(XMP)', '#xmp=']) {
    const { choices, problems } = readLink(fw, hash);
    assert.deepEqual(problems, [], hash);
    assert.deepEqual(choices.map((c) => [c.setting.id, c.value]), [['extreme-memory-profile-xmp', null]], hash);
    assert.equal(writeLink(choices), '#xmp', hash);
  }
  assert.equal(readLink(fw, '#fast-boot=purple').problems[0]?.kind, 'unknown-value'); // a wrong value still asks

  /** @param {string} hash @param {string} kind */
  const step = (hash, kind) => { const found = guide(hash).filter((s) => s.kind === kind).at(-1); assert.ok(found, `${hash}: ${kind}`); return found; };
  const listed = step('#network-stack', 'value'); // a real picture of the list: all of it is marked, no single line
  assert.equal(listed.text, 'Choose the value you want.');
  assert.equal(listed.image, 'net-list');
  assert.deepEqual(listed.box, [508, 381, 266, 38]);
  assert.deepEqual(listed.notes, ['Possible values: Disabled, Enabled.']);

  const drawn = step('#cpu-lite-load', 'value'); // no picture of the list: all options as a drawing
  assert.equal(drawn.drawing?.rows.length, 24);
  assert.equal(drawn.drawing?.target, -1);

  assert.deepEqual(guide('#xmp').map((s) => s.kind), guide('#xmp=on').map((s) => s.kind)); // the same way
  assert.equal(guide('#xmp')[0]?.kind, 'warn'); // warnings stay
  const notes = guide('#fast-boot').flatMap((s) => s.notes).join(' ');
  assert.match(notes, /only change this line while \*\*MSI Fast Boot\*\*/); // "needs" notes stay
  assert.doesNotMatch(notes, /Does it already show/);

  const typed = step('#cpu-ratio', 'type');
  assert.equal(typed.text, 'Go to **CPU Ratio**, type the value you want and press Enter.');
  assert.deepEqual(typed.keys, ['↓', 'Enter']);
  assert.ok(typed.notes.includes('Possible values: Auto, or 0 to 120.'));
  assert.ok(typed.notes.includes('For **Auto**, type **0**.'));
  assert.ok(step('#dram-voltage', 'type').notes.includes('Possible values: Auto, or 0.85 to 2.2.'));
  const switched = step('#ez-led-control', 'switch');
  assert.equal(switched.text, 'Click **EZ LED Control** until it shows the value you want.');
  assert.ok(switched.notes.includes('Possible values: On, Off.'));
  const direct = step('#cpu-fan1-fan-type', 'value');
  assert.equal(direct.text, 'Choose the value you want for CPU Fan1 Fan Type.');
  assert.deepEqual(direct.box, [92, 238, 146, 27]); // both buttons, not one of them
  assert.ok(direct.notes.includes('Possible values: PWM, DC.'));
});

test('settings with and without a value go into one guide', () => {
  const { choices, problems } = readLink(fw, '#xmp=on&fast-boot&cpu-ratio&secure-boot=on');
  assert.deepEqual(problems, []);
  assert.equal(writeLink(choices), '#xmp=1&fastboot&cpuratio&sb=1');
  const steps = buildGuide(fw, choices);
  assert.equal(steps.filter((s) => s.kind === 'save').length, 1);
  assert.match(steps.find((s) => s.kind === 'save')?.notes[0] ?? '', /only show: \*\*Extreme Memory Profile\(XMP\)\*\*: Enabled, \*\*Fast Boot\*\*, \*\*Secure Boot\*\*: Enabled, \*\*CPU Ratio\*\*\.$/);
  assert.deepEqual(steps.filter((s) => s.kind === 'value').map((s) => s.text), ['Choose the value you want.', 'Choose **Enabled**.']);
});

test('a guide that saves nothing does not promise a restart', () => {
  for (const hash of ['#nvme-ssd-self-test', '#secure-erase', '#save-overclocking-profile-1', '#oc-profile-save-to-usb']) {
    const steps = guide(hash);
    assert.equal(steps.some((s) => s.kind === 'save'), false, hash);
    assert.doesNotMatch(steps.at(-1)?.notes.join(' ') ?? '', /restarts/, hash);
    assert.match(steps.at(-1)?.notes.join(' ') ?? '', /Quit without saving/, hash);
  }
  assert.match(guide('#fast-boot=off').at(-1)?.notes.join(' ') ?? '', /restarts with the new settings/);
  assert.match(guide('#restore-defaults').at(-1)?.notes.join(' ') ?? '', /restarts with the new settings/);
});

test('a question step only names keys and answers that fit', () => {
  /** @param {string} hash */
  const question = (hash) => guide(hash).find((s) => s.kind === 'question');
  assert.deepEqual(question('#secure-erase')?.keys, ['←→', 'Enter']); // a Yes/No question with a picture
  assert.deepEqual(question('#administrator-password')?.keys, []); // typing, as its own text says
  assert.deepEqual(question('#hdd-order.boot-option-2')?.keys, ['↑↓', 'Enter']);
  assert.match(question('#hdd-order.boot-option-2')?.text ?? '', /from the list/);
  assert.match(question('#keys.delete-all-secure-boot-variables')?.text ?? '', /^Read what the BIOS shows/); // no picture: no promise that it asks first
});

test('warnings and notes from the manual and the BIOS help are in the guide', () => {
  assert.match(guide('#msi-fast-boot=enabled')[0]?.notes.join(' ') ?? '', /GO2BIOS/);
  assert.match(guide('#administrator-password')[0]?.notes.join(' ') ?? '', /clearing the CMOS/);
  /** @param {string} hash */
  const notes = (hash) => guide(hash).flatMap((s) => s.notes).join(' ');
  assert.match(notes('#fast-boot=off'), /only change this line while \*\*MSI Fast Boot\*\* is set to \*\*Disabled\*\*/);
  assert.doesNotMatch(notes('#msi-fast-boot=off&fast-boot=off'), /only change this line/);
  assert.match(notes('#cpu-ratio=40'), /missing unless \*\*CPU Ratio Apply Mode\*\* is set to \*\*All Core\*\*/);
  assert.match(notes('#secure-boot-mode=standard'), /missing unless \*\*Secure Boot\*\* is set to \*\*Enabled\*\*/);
  assert.match(notes('#cpu-fan1-fan-type=dc'), /fan still turns/);
  assert.match(notes('#xmp=on'), /red already\? Then XMP is on/);
});

test('a list that looks the same as another one uses its picture and says so', () => {
  /** @param {string} hash */
  const value = (hash) => guide(hash).find((s) => s.kind === 'value');
  const [own, other] = [value('#pci-express-root-port-24-aspm=l1'), value('#pci-express-root-port-3-aspm=l1')];
  assert.equal(other?.image, 'root-port-list');
  assert.deepEqual(other?.box, own?.box);
  assert.deepEqual(own?.notes, []);
  assert.match(other?.notes.join(' ') ?? '', /shows the list of \*\*PCI Express Root Port 24 ASPM\*\*/);
});

test('an option below the visible part of a long list is drawn, the others are on the picture', () => {
  /** @param {string} hash */
  const value = (hash) => guide(hash).find((s) => s.kind === 'value');
  assert.equal(value('#dq-odt-vref=-11')?.image, 'odt-vref-list');
  assert.equal(value('#dq-odt-vref=-12')?.image, undefined);
  assert.equal(value('#dq-odt-vref=-12')?.drawing?.rows.at(value('#dq-odt-vref=-12')?.drawing?.target ?? -1)?.name, '-12');
});

test('clearing the TPM has its own warning, and settings that are not on the screen are not offered', () => {
  const steps = guide('#pending-operation=tpm-clear');
  assert.match(steps[0]?.notes.join(' ') ?? '', /BitLocker.*recovery key.*Windows Hello/);
  assert.deepEqual(steps.map((s) => s.target ?? s.kind), ['warn', 'enter', 'F7', 'Settings', 'Security', 'Trusted Computing', 'Pending operation', 'TPM Clear', 'Yes', 'done']);
  assert.equal(coverage(steps), 'full');
  for (const id of ['device-select', 'hashpolicy', 'dq-dfe-training', 'disable-odt-static']) assert.equal(findSettings(fw, id).length, 0, id);
});

test('XMP is changed with its big button, or through the menu', () => {
  assert.deepEqual(findSettings(fw, 'xmp')[0]?.options, ['Disabled', 'Enabled', 'Profile 2']);
  /** @param {string} hash @param {boolean} [byMenu] */
  const way = (hash, byMenu) => buildGuide(fw, readLink(fw, hash).choices, byMenu);
  /** @param {string} hash @param {boolean} [byMenu] */
  const kinds = (hash, byMenu) => way(hash, byMenu).map((s) => s.kind);
  for (const hash of ['#xmp', '#xmp=0', '#xmp=1']) {
    assert.deepEqual(kinds(hash), ['warn', 'enter', 'mode', 'press', 'save', 'done'], hash);
    assert.deepEqual(kinds(hash, true), ['warn', 'enter', 'mode', 'open', 'pick', 'value', 'save', 'done'], hash);
    assert.equal(way(hash).find((s) => s.kind === 'press')?.otherWay, 'menu', hash);
    assert.equal(way(hash, true).find((s) => s.kind === 'pick')?.otherWay, 'button', hash);
    assert.equal(way(hash, true).find((s) => s.kind === 'value')?.image, 'xmp-list', hash);
    assert.equal(coverage(way(hash, true)), 'full', hash);
  }
  assert.deepEqual(way('#xmp', true).find((s) => s.kind === 'value')?.notes, ['Possible values: Disabled, Enabled.']);
  for (const byMenu of [false, true]) { // only the button is known for the second profile
    const steps = way('#xmp=2', byMenu);
    assert.deepEqual(steps.map((s) => s.kind), ['warn', 'enter', 'mode', 'check', 'press', 'save', 'done']);
    assert.match(steps[3]?.notes.join(' ') ?? '', /None.*no second profile/);
    assert.equal(steps[4]?.otherWay, undefined);
    assert.match(steps[5]?.notes[0] ?? '', /\(XMP\)\*\*\.$/); // not how the BIOS writes the value
  }
});

test('a number is typed into the real field, and training lists are all real pictures', () => {
  for (const id of ['cpu-ratio', 'cpu-sa-voltage', 'tcl', 'global-pd']) {
    const step = guide(`#${id}=auto`).find((s) => s.kind === 'type');
    assert.equal(step?.image, `field-${id}`);
    assert.equal(step?.box?.[0], 718, id);
  }
  const typed = fw.settings.filter((s) => ['overclocking', 'dram'].includes(s.menu) && ['number', 'voltage'].includes(s.kind));
  assert.equal(typed.length, 110);
  assert.equal(new Set(typed.map((s) => s.at[0]?.image)).size, 110);
  const training = fw.settings.filter((s) => s.menu === 'dram-training');
  assert.equal(training.length, 36);
  assert.deepEqual(training.filter((s) => !s.list).map((s) => s.id), []);
});

test('a voltage offset above what the BIOS file allows is refused', () => {
  assert.equal(readLink(fw, '#cpu-core-voltage-offset=5').problems[0]?.kind, 'unknown-value');
  assert.equal(readLink(fw, '#cpu-core-voltage-offset=50').problems[0]?.kind, 'unknown-value');
  assert.equal(readLink(fw, '#cpu-core-voltage-offset=0.05').choices[0]?.value, '0.05');
});

test('a made-up link stays small and fast', () => {
  const started = Date.now();
  const many = readLink(fw, `#${Array.from({ length: 3000 }, (_, n) => `a${n}=1`).join('&')}`);
  assert.ok(many.problems.length <= 40);
  const long = readLink(fw, `#${'x'.repeat(100_000)}=${'y'.repeat(100_000)}&fast-boot=${'z'.repeat(100_000)}`);
  assert.ok(long.problems.every((p) => p.input.length <= 160));
  assert.equal(long.problems.length, 2);
  assert.ok(Date.now() - started < 5000, 'reading the links took too long');
  for (const hash of ['#__proto__=1', '#constructor=valueOf', '#toString', '#%E0%A4%A=1', '#=&=&&']) assert.equal(readLink(fw, hash).choices.length, 0, hash);
});

test('the marked spot of a step back is named as the way back, not as its goal', () => {
  const back = guide('#fast-boot=off&secure-boot=on').find((s) => s.kind === 'back');
  assert.equal(back?.target, 'Back');
  assert.match(back?.text ?? '', /\*\*Settings\*\*/);
});

test('search finds common names', () => {
  /** @type {[string, string][]} */
  const wanted = [['xmp', 'extreme-memory-profile-xmp'], ['vt-x', 'intel-virtualization-tech'], ['resizable bar', 're-size-bar-support'], ['tpm', 'security-device-support'], ['wake on lan', 'resume-by-pci-e-device'], ['fast boot', 'fast-boot']];
  for (const [query, id] of wanted) assert.equal(search(fw, query)[0]?.id, id, query);
});

test('source files stay below 1000 lines', () => {
  for (const file of readdirSync(new URL('src/', ROOT))) assert.ok(readFileSync(new URL(`src/${file}`, ROOT), 'utf8').split('\n').length <= 1000, file);
});
