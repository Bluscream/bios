/**
 * The logic of the guides without any DOM: reads links, finds settings and turns them into a list of steps.
 *
 * @typedef {[number, number, number, number]} Box x, y, width and height in pixels of the picture
 * @typedef {{ image: string, box: Box, scrolled: boolean, row?: number }} Place row: where the line with the name starts, if the box is only a part of it
 * @typedef {{ name: string, parent: string | null, images: string[], at?: Place[], back: Box }} Menu
 * @typedef {{ id: string, value: string, why: 'grey' | 'hidden' | 'fixed' }} Need fixed: grey or missing, the BIOS only says "not available"
 * @typedef {{ image: string, box: Box, text: string, notes: string[] }} Press a click on a big button, in the words of this board
 * @typedef {'choice' | 'number' | 'voltage' | 'switch' | 'direct' | 'pick' | 'action'} Kind
 * @typedef {{
 *   id: string, key?: string, short?: Record<string, string>, name: string, menu: string, kind: Kind, at: Place[], options?: string[], min?: number, max?: number,
 *   list?: { image: string, boxes: Record<string, Box>, of?: string }, question?: { image: string, box: Box }, risk?: string,
 *   button?: Record<string, Press & { check?: Press }>, about?: string, note?: string, after?: string, save?: boolean, needs?: Need,
 *   aliases?: string[], amd?: string[], intel?: string[], similar?: string[], valueAliases?: Record<string, string[]>,
 *   state?: 'hidden' | 'unsupported', where?: string
 * }} Setting button: a second way to set it, with a big button in EZ Mode: by value, and "any" for a link without one; check: what to look at first; key: its name in links, the same on every board; short: the names of the options in links; list.of: the picture shows the equal list of this other setting; amd, intel: what boards for these processors call it; similar: only comparable, found by the search but never by a link; state: why nobody can change it; where: its menu, only in the list of all boards
 * @typedef {{
 *   id: string, vendor: string, board: string, boardCode: string, biosDate: string, enterKey: string,
 *   images: Record<string, { src: string, w: number, h: number }>, menus: Record<string, Menu>,
 *   bootKey?: string, bootMenu?: { image: string, box: Box, row?: number, note?: string }, goals?: Record<string, string[]>,
 *   risks: Record<string, string>, settings: Setting[], locked?: Setting[], manual?: Record<string, Ref[]>
 * }} Firmware bootKey: opens the menu of drives, bootMenu: its picture, with a note about it; goals: facts about this board for a goal of goals.js; manual: places in the manuals, from manual.json
 * @typedef {import('./manual-view.js').Ref} Ref
 *
 * @typedef {{ setting: Setting, value: string | null, note?: string }} Choice value is null when the setting has none, or when the reader decides in the BIOS; note: said at its first step
 * @typedef {{ kind: 'unknown-setting' | 'unknown-value' | 'ambiguous' | 'alone' | 'locked' | 'unknown-goal' | 'goal-missing', input: string, missing?: string[], setting?: Setting, suggestions: Setting[] }} Problem
 *
 * @typedef {{ title: string, rows: { name: string, value?: string }[], target: number, popup: boolean }} Drawing
 * @typedef {{
 *   kind: 'goal' | 'warn' | 'enter' | 'look' | 'bootmenu' | 'bootpick' | 'mode' | 'open' | 'back' | 'check' | 'press' | 'pick' | 'value' | 'type' | 'switch' | 'question' | 'save' | 'done',
 *   text: string, notes: string[], keys: string[], image?: string, box?: Box, row?: number, target?: string, drawing?: Drawing, choice?: Choice, menu?: string, otherWay?: 'menu' | 'button', link?: { href: string, text: string }
 * }} Step otherWay: the same setting can also be changed there, see buildGuide
 */

import { t } from './i18n.js';

const ON = ['on', 'enable', 'yes', 'true'];
const OFF = ['off', 'disable', 'no', 'false'];
/** Limits for a link. Far more than anyone chooses by hand, and they keep a made-up link from freezing the page. */
const MAX_PARTS = 40;
const MAX_LENGTH = 160;

/** Readable form for links: "Re-Size BAR Support" -> "re-size-bar-support". @param {string} text */
export function slug(text) {
  const low = text.trim().toLowerCase();
  if (low === '+') return 'plus';
  if (low === '-') return 'minus';
  return low.replace(/^-(?=\d)/, 'minus-').replace(/^\+(?=\d)/, 'plus-').replaceAll('℃', 'c').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Form for comparing, without any separators. @param {string} text */
const compact = (text) => slug(text).replaceAll('-', '');

/** Lower case words of any language, without accents. @param {string} text */
const plain = (text) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** @param {string} text */
export function decode(text) {
  try {
    return decodeURIComponent(text);
  } catch (error) {
    if (error instanceof URIError) return text; // a lone % that a person typed
    throw error;
  }
}

/** A key as keyboards of the reader's language print it; other keys have the same name everywhere. @param {string} key */
export const keyName = (key) => (key === 'Delete' ? t('Delete') : key);

/** All names that mean this setting. @param {Setting} setting */
export const namesOf = (setting) => [setting.name, ...(setting.aliases ?? []), ...(setting.amd ?? []), ...(setting.intel ?? [])];

/** The menus from the top down to the given one. @param {Firmware} fw @param {string} id @returns {string[]} */
export function menuPath(fw, id) {
  const parent = menu(fw, id).parent;
  return parent ? [...menuPath(fw, parent), id] : [id];
}

/** @param {Firmware} fw @param {string} id */
export const menuText = (fw, id) => menuPath(fw, id).map((m) => menu(fw, m).name).join(' > ');

/** @param {Firmware} fw @param {string} id */
function menu(fw, id) {
  const found = fw.menus[id];
  if (!found) throw new Error(`Unknown menu ${id}`);
  return found;
}

/** Number of single-letter edits between two words. @param {string} a @param {string} b */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

/** Searches names, menus and other common names; the best matches come first. @param {Firmware} fw @param {string} query @returns {Setting[]} */
export function search(fw, query) {
  const words = plain(query).split(' ').filter(Boolean);
  const whole = compact(query);
  if (!words.length) return [];
  return fw.settings
    .map((setting) => {
      const names = [...namesOf(setting), ...(setting.key ? [setting.key] : []), ...(setting.similar ?? [])];
      const compacts = names.map(compact);
      const all = `${compacts.join(' ')} ${compact(menuText(fw, setting.menu))} ${plain(`${setting.about ?? ''} ${setting.about ? t(setting.about) : ''}`)}`;
      let score = 0;
      if (whole && compacts.includes(whole)) score = 100;
      else if (whole && compacts.some((n) => n.startsWith(whole))) score = 80;
      else if (whole && compacts.some((n) => n.includes(whole))) score = 60;
      else if (words.every((w) => compacts.some((n) => n.includes(w)))) score = 50;
      else if (words.every((w) => all.includes(w))) score = 30;
      return { setting, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.setting);
}

/** Settings a person may have meant, also with typing errors. @param {Firmware} fw @param {string} input */
export function suggest(fw, input) {
  const found = search(fw, input);
  if (found.length) return found.slice(0, 6);
  const wanted = compact(input);
  const words = slug(input).split('-').filter((w) => w.length > 2);
  return fw.settings
    .map((setting) => {
      const names = namesOf(setting).map(compact);
      const edits = Math.min(...names.map((n) => distance(wanted, n) / Math.max(wanted.length, n.length, 1)));
      const shared = words.filter((w) => names.some((n) => n.includes(w))).length / Math.max(words.length, 1);
      return { setting, score: 1 - edits + shared };
    })
    .filter((r) => r.score > 0.55)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((r) => r.setting);
}

/** All settings a name in a link can stand for, a short key or any longer name: usually one, more when two menus use the same name. @param {Firmware} fw @param {string} name */
export function findSettings(fw, name) {
  const wanted = compact(name);
  if (!wanted) return [];
  const short = fw.settings.filter((s) => s.key === wanted);
  if (short.length === 1) return short;
  const exact = fw.settings.filter((s) => compact(s.id) === wanted || compact(`${menuText(fw, s.menu)} ${s.name}`) === wanted || compact(`${menu(fw, s.menu).name} ${s.name}`) === wanted);
  if (exact.length === 1) return exact;
  const byName = fw.settings.filter((s) => compact(s.name) === wanted);
  return byName.length ? byName : fw.settings.filter((s) => namesOf(s).some((a) => compact(a) === wanted));
}

/** True when the input ends in the middle of a number of the option. @param {string} option @param {string} input */
const cutsNumber = (option, input) => slug(option).startsWith(slug(input)) && /^\d\d/.test(slug(option).slice(slug(input).length - 1));

/** The exact value as the BIOS writes it, or null. @param {Setting} setting @param {string} input @returns {string | null} */
export function findValue(setting, input) {
  if (setting.kind === 'number' || setting.kind === 'voltage') {
    const text = input.trim().toLowerCase().replace(',', '.').replace(/\s*(v|w|a|s)$/, '');
    if (text === 'auto') return 'Auto';
    if (!(setting.kind === 'number' ? /^\d+$/ : /^\d+(\.\d+)?$/).test(text)) return null;
    const number = Number(text);
    return number >= (setting.min ?? 0) && number <= (setting.max ?? Infinity) ? text : null;
  }
  const options = setting.options ?? [];
  const wanted = compact(input);
  const small = input.trim().toLowerCase();
  const exact = options.find((o) => compact(o) === wanted) ?? options.find((o) => setting.short?.[o] === small) ?? options.find((o) => setting.valueAliases?.[o]?.some((a) => compact(a) === wanted));
  if (exact) return exact;
  const group = [ON, OFF].find((g) => g.includes(wanted));
  if (group) {
    const same = group === ON ? ['on', 'enabled'] : ['off', 'disabled'];
    return options.find((o) => [o, ...(setting.valueAliases?.[o] ?? [])].some((n) => same.includes(compact(n)))) ?? null;
  }
  const starting = wanted ? options.filter((o) => [o, ...(setting.valueAliases?.[o] ?? [])].some((n) => compact(n).startsWith(wanted) && !cutsNumber(n, input))) : []; // C1 is not the start of C10
  return starting.length === 1 ? starting[0] ?? null : null;
}

/** @param {Setting} setting */
export const needsValue = (setting) => setting.kind !== 'action' && setting.kind !== 'pick';

/** The numbers a setting takes, as text. @param {Setting} setting */
export const rangeText = (setting) => (setting.max === undefined ? t('a number') : t('{min} to {max}', { min: setting.min ?? 0, max: setting.max }));

/** Everything a setting can be set to, as text. @param {Setting} setting */
const valuesText = (setting) => setting.options?.join(', ') ?? t('Auto, or {range}', { range: rangeText(setting) });

/** Reads the part of the address after the #. @param {Firmware} fw @param {string} hash */
export function readLink(fw, hash) {
  /** @type {Choice[]} */ const choices = [];
  /** @type {Problem[]} */ const problems = [];
  for (const part of hash.replace(/^#/, '').split('&').filter((p) => p.trim()).slice(0, MAX_PARTS)) {
    const cut = part.indexOf('=');
    const name = decode(cut < 0 ? part : part.slice(0, cut)).trim().slice(0, MAX_LENGTH);
    const input = cut < 0 ? '' : decode(part.slice(cut + 1)).trim().slice(0, MAX_LENGTH);
    const found = findSettings(fw, name);
    const setting = found[0];
    if (!setting) {
      const locked = findSettings({ ...fw, settings: fw.locked ?? [] }, name)[0];
      if (locked) problems.push({ kind: 'locked', input: name, setting: locked, suggestions: [] });
      else problems.push({ kind: 'unknown-setting', input: name, suggestions: suggest(fw, name) });
    }
    else if (found.length > 1) problems.push({ kind: 'ambiguous', input: name, suggestions: found });
    else {
      const value = needsValue(setting) && input ? findValue(setting, input) : null;
      if (needsValue(setting) && input && value === null) { // no value at all is fine: the guide then shows what can be chosen
        problems.push({ kind: 'unknown-value', input, setting, suggestions: [] });
        continue;
      }
      const same = choices.findIndex((c) => c.setting === setting);
      if (same >= 0) choices.splice(same, 1); // the last one in the link wins
      choices.push({ setting, value });
    }
  }
  const alone = choices.find((c) => c.setting.kind === 'action');
  if (alone && choices.length > 1) {
    for (const c of choices.filter((x) => x.setting.kind === 'action')) problems.push({ kind: 'alone', input: c.setting.name, setting: c.setting, suggestions: [] });
    return { choices: choices.filter((c) => c.setting.kind !== 'action'), problems };
  }
  return { choices, problems };
}

/** The value as links write it. @param {Setting} setting @param {string} value */
const shortValue = (setting, value) => setting.short?.[value] ?? (/^[\d.]+$/.test(value) ? value : slug(value));

/** The shortest link for some choices; readLink also takes the long names of older links. @param {Choice[]} choices */
export const writeLink = (choices) => `#${choices.map(({ setting, value }) => (setting.key ?? setting.id) + (value === null ? '' : `=${shortValue(setting, value)}`)).join('&')}`;

/** The places in the manuals about a setting, or else about its menu. @param {Firmware} fw @param {Setting} setting @returns {Ref[]} */
export function manualFor(fw, setting) {
  const own = fw.manual?.[`setting:${setting.id}`];
  return own ?? manualForMenu(fw, setting.menu);
}

/** The places about a menu. The manuals often only explain the menu above it, but that is said there. @param {Firmware} fw @param {string} id @returns {Ref[]} */
export function manualForMenu(fw, id) {
  if (menuPath(fw, id).includes('secure-boot')) return []; // the manuals do not mention it, only the menu above
  for (const m of menuPath(fw, id).reverse()) {
    const refs = fw.manual?.[`menu:${m}`];
    if (refs) return refs;
  }
  return [];
}

/** The places that help with one step of a guide. @param {Firmware} fw @param {Step} step @returns {Ref[]} */
export function manualForStep(fw, step) {
  if (step.kind === 'open' && step.menu) return fw.manual?.[`menu:${step.menu}`] ?? [];
  if (step.choice) return manualFor(fw, step.choice.setting);
  const topic = { enter: 'enter', mode: 'keys', save: 'keys', done: 'clear-cmos' }[/** @type {string} */ (step.kind)];
  return (topic && fw.manual?.[topic]) || [];
}

/** The big button for a choice, if this guide uses it. @param {Choice} choice @param {boolean} byMenu */
function buttonFor({ setting, value }, byMenu) {
  const inMenu = value === null || !setting.list || value in setting.list.boxes;
  return byMenu && inMenu ? undefined : setting.button?.[value ?? 'any'];
}

/** Order of the BIOS menus, so that nobody walks the same way twice; the buttons are in EZ Mode, which comes first. @param {Firmware} fw @param {Choice[]} choices @param {boolean} byMenu */
function inMenuOrder(fw, choices, byMenu) {
  /** @param {Choice} c */ const place = (c) => (buttonFor(c, byMenu) ? -1 : fw.settings.indexOf(c.setting));
  const sorted = [...choices].sort((a, b) => place(a) - place(b));
  for (const choice of [...sorted]) {
    const need = sorted.findIndex((c) => c.setting.id === choice.setting.needs?.id);
    const own = sorted.indexOf(choice);
    if (need > own) sorted.splice(own, 0, ...sorted.splice(need, 1));
  }
  return sorted;
}

/** The BIOS list as text, for a step without a picture. @param {Firmware} fw @param {string} menuId @param {string} target @returns {Drawing} */
function drawMenu(fw, menuId, target) {
  const menus = Object.values(fw.menus).filter((m) => m.parent === menuId).map((m) => m.name);
  const names = [...new Set([...menus, ...fw.settings.filter((s) => s.menu === menuId).map((s) => s.name)])];
  const at = names.indexOf(target);
  const from = Math.max(0, Math.min(at - 4, names.length - 9));
  const rows = names.slice(from, from + 9).map((name) => ({ name }));
  return { title: menuText(fw, menuId), rows, target: at - from, popup: false };
}

/** The list of values as text: around the wanted one, or all of them when none is wanted. @param {Setting} setting @param {string | null} value @returns {Drawing} */
function drawList(setting, value) {
  const options = setting.options ?? [];
  if (value === null) return { title: setting.name, rows: options.map((name) => ({ name })), target: -1, popup: true };
  const at = options.indexOf(value);
  const from = Math.max(0, Math.min(at - 4, options.length - 9));
  return { title: setting.name, rows: options.slice(from, from + 9).map((name) => ({ name })), target: at - from, popup: true };
}

/** The smallest box around some boxes. @param {Box[]} boxes @returns {Box} */
function around(boxes) {
  const x = Math.min(...boxes.map((b) => b[0]));
  const y = Math.min(...boxes.map((b) => b[1]));
  return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y];
}

/** Steps from the open menu to another one. @param {Firmware} fw @param {string | null} from @param {string} to @returns {Step[]} */
function walk(fw, from, to) {
  /** @type {Step[]} */ const steps = [];
  const here = from ? menuPath(fw, from) : [];
  const there = menuPath(fw, to);
  let shared = 0;
  while (shared < here.length && here[shared] === there[shared]) shared++;
  const up = here.length - shared;
  const esc = up === 1 ? t('**Esc** once') : t('**Esc** {n} times', { n: up });
  const root = there[0] ?? to;
  const tile = shared === 0 && from && here[0] !== 'ez-mode' && here[0] !== 'hardware-monitor' && (root === 'settings' || root === 'overclocking');
  if (up > 0 && from && !tile && here[0] !== 'ez-mode') {
    const now = menu(fw, from);
    const goal = shared ? menu(fw, there[shared - 1] ?? to).name : t('the main page');
    const image = now.images[0];
    const cross = here[0] === 'hardware-monitor';
    const text = up > 1 ? (cross ? t('Go back to **{goal}**: press {esc}, or click the marked X {n} times.', { goal, esc, n: up }) : t('Go back to **{goal}**: press {esc}, or click the marked arrow {n} times.', { goal, esc, n: up }))
      : (cross ? t('Go back to **{goal}**: press {esc}, or click the marked X.', { goal, esc }) : t('Go back to **{goal}**: press {esc}, or click the marked arrow.', { goal, esc }));
    steps.push({
      kind: 'back', text,
      notes: shared ? [] : [t('Stop at the main page. One more Esc there asks "Quit without saving?" with **Yes** already chosen, which drops your changes.')],
      keys: Array.from({ length: up }, () => 'Esc'), target: t('Back'), // names the marked spot, which is the arrow and not the goal
      ...(image ? { image, box: now.back } : { drawing: { title: menuText(fw, from), rows: [{ name: '← Back (Esc)' }], target: 0, popup: false } }),
    });
  }
  for (const id of there.slice(shared)) {
    const next = menu(fw, id);
    const place = next.at?.[0];
    if (id === 'ez-mode') continue;
    if (tile && id === root) {
      const image = menu(fw, from).images[0];
      steps.push({
        kind: 'open', menu: id, text: t('Click **{name}** on the left.', { name: root === 'settings' ? 'SETTINGS' : 'OC' }), target: next.name,
        notes: [t('With the keyboard: press {esc} to get to the main page, no more than that. Then move to the tile with the arrow keys and press Enter.', { esc })],
        keys: [...Array.from({ length: up }, () => 'Esc'), '←→↑↓', 'Enter'],
        ...(image && place ? { image, box: place.box } : { drawing: { title: t('Main page'), rows: [{ name: next.name }], target: 0, popup: false } }),
      });
      continue;
    }
    const top = next.parent === null;
    /** @type {string[]} */ const notes = [];
    if (place?.scrolled) notes.push(t('The list is long. Scroll down until you see this line.'));
    if (top && !steps.length) notes.push(t('Do not press Esc on this page: it asks "Quit without saving?" with **Yes** already chosen.'));
    if (id === 'hardware-monitor') notes.push(t('A mouse is easier than the keyboard on this page.'));
    steps.push({
      kind: 'open', menu: id, text: t('Open **{name}**.', { name: top ? { settings: 'SETTINGS', overclocking: 'OC', 'oc-profiles': 'OC PROFILE' }[id] ?? next.name.toUpperCase() : next.name }),
      notes, keys: [top ? '←→↑↓' : '↓', 'Enter'], target: next.name,
      ...(place ? { image: place.image, box: place.box } : { drawing: drawMenu(fw, next.parent ?? id, next.name) }),
    });
  }
  return steps;
}

/** The steps that change one setting with its big button. @param {Choice} choice @param {Press & { check?: Press }} button @returns {Step[]} */
function press(choice, button) {
  /** @type {(kind: 'check' | 'press', on: Press) => Step} */
  const step = (kind, { image, box, text, notes }) => ({ kind, text: t(text), notes: notes.map((n) => t(n)), keys: ['Click'], image, box, choice, target: choice.setting.name });
  const last = step('press', button);
  if (choice.note) last.notes.push(choice.note);
  last.notes.push(t('The button only works with a mouse.'));
  if (buttonFor(choice, true) === undefined) last.otherWay = 'menu';
  return [...(button.check ? [step('check', button.check)] : []), last];
}

/** The steps that change one setting, once its menu is open. @param {Firmware} fw @param {Choice} choice @param {Choice[]} all @returns {Step[]} */
function change(fw, choice, all) {
  const { setting, value } = choice;
  const place = setting.at[0];
  const need = setting.needs;
  /** @type {string[]} */ const notes = [];
  if (place?.scrolled) notes.push(t('The list is long. Scroll down until you see this line.'));
  if (need && !all.some((c) => c.setting.id === need.id && c.value === need.value)) {
    const other = fw.settings.find((s) => s.id === need.id)?.name ?? need.id;
    const values = { other, value: need.value };
    notes.push(need.why === 'grey' ? t('This line is grey unless **{other}** is set to **{value}**.', values)
      : need.why === 'hidden' ? t('This line is missing unless **{other}** is set to **{value}**.', values)
        : t('You can only change this line while **{other}** is set to **{value}**.', values));
  }
  if (!place) notes.push(t('Your BIOS may not show this line. It is in the BIOS file, but we have no picture of it.'));
  if (menuPath(fw, setting.menu)[0] === 'overclocking' && setting.id !== 'oc-explore-mode') notes.push(t('Line missing? Set **OC Explore Mode** at the top of the OC page to **Expert**.'));
  if (setting.note) notes.push(t(setting.note));
  if (choice.note) notes.push(choice.note);
  const where = place ? { image: place.image, box: place.box, ...(place.row === undefined ? {} : { row: place.row }) } : { drawing: drawMenu(fw, setting.menu, setting.name) };
  const base = { notes, choice, target: setting.name, ...where };
  const { name } = setting;
  const listed = setting.button && setting.list ? { ...setting, options: Object.keys(setting.list.boxes) } : setting; // the button can have more
  const possible = t('Possible values: {list}.', { list: valuesText(listed) }); // for a link without a value: the reader decides in the BIOS

  if (setting.kind === 'switch') {
    if (value === null) notes.push(possible);
    return [{ ...base, kind: 'switch', text: value === null ? t('Click **{name}** until it shows the value you want.', { name }) : t('Click **{name}** until it is **{value}**.', { name, value }), keys: ['←→↑↓', 'Enter'] }];
  }
  if (setting.kind === 'number' || setting.kind === 'voltage') {
    if (value === null) notes.push(possible, t('For **Auto**, type **0**.'));
    if (value === null || value === 'Auto') notes.push(t('This BIOS stores Auto as 0. Check that the line shows **Auto** afterwards.'));
    if (value === null) return [{ ...base, kind: 'type', text: t('Go to **{name}**, type the value you want and press Enter.', { name }), keys: ['↓', 'Enter'] }];
    const typed = value === 'Auto' ? '0' : value;
    return [{ ...base, kind: 'type', text: t('Go to **{name}**, type **{value}** and press Enter.', { name, value: typed }), keys: ['↓', ...typed, 'Enter'] }];
  }
  const boxes = setting.list?.boxes ?? {};
  const one = value === null ? undefined : boxes[value];
  const marked = value === null ? Object.values(boxes) : one ? [one] : []; // without a value the whole list is marked, not one line
  const list = setting.list && marked.length ? { image: setting.list.image, box: around(marked) } : null;
  if (setting.kind === 'direct') {
    if (value === null) return [{ ...base, notes: [...notes, possible], kind: 'value', text: t('Choose the value you want for {name}.', { name }), keys: ['Click'] }];
    return [{ ...base, ...list, kind: 'value', text: t('Choose **{value}** for {name}.', { name, value }), target: value, keys: ['Click'] }];
  }

  if (value !== null) notes.unshift(t('Does it already show **{value}**? Then there is nothing to change here.', { value }));
  /** @type {Step[]} */
  const steps = [{ ...base, kind: 'pick', text: t('Open **{name}**.', { name }), keys: ['↓', 'Enter'], ...(setting.button ? { otherWay: /** @type {const} */ ('button') } : {}) }];
  if (needsValue(setting)) {
    const other = setting.list?.of ? [t('This picture shows the list of **{name}**. The list of your setting has the same values at the same place.', { name: setting.list.of })] : [];
    const drawn = [t('Your list can have another order, or more or fewer lines.')];
    steps.push({
      kind: 'value', text: value === null ? t('Choose the value you want.') : t('Choose **{value}**.', { value }), keys: ['↑↓', 'Enter'], target: value ?? name, choice,
      notes: list ? [...(value === null ? [possible] : []), ...other] : drawn, // a drawing names the values itself
      ...(list ?? { drawing: drawList(setting, value) }),
    });
  } else {
    const list = setting.kind === 'pick';
    const text = setting.after ? t(setting.after) : list ? t('Choose the entry you want from the list.')
      : t('Read what the BIOS shows now. If it asks a question, choose **Yes** to go on or **No** to stop.'); // no picture, so no promise that it asks
    const keys = list ? ['↑↓', 'Enter'] : setting.question || !setting.after ? ['←→', 'Enter'] : []; // a text of its own says what to press
    steps.push({ kind: 'question', text, notes: [], keys, target: setting.question ? 'Yes' : t('the next step'), choice, ...(setting.question ?? {}) });
  }
  return steps;
}

/** The whole guide for one or more settings. @param {Firmware} fw @param {Choice[]} choices @param {boolean} [byMenu] go through the menus also where a big button in EZ Mode does the same @returns {Step[]} */
export function buildGuide(fw, choices, byMenu = false) {
  const risks = [...new Set(inMenuOrder(fw, choices, byMenu).flatMap((c) => c.setting.risk ?? []))].map((r) => t(fw.risks[r] ?? r));
  const steps = partSteps(fw, choices, byMenu);
  if (risks.length) steps.unshift({ kind: 'warn', text: t('Read this before you start.'), notes: risks, keys: [] });
  steps.push({
    kind: 'done', text: t('Done.'), keys: [],
    notes: steps.some((s) => s.kind === 'save') ? [t('The PC restarts with the new settings. Windows or Linux should start as usual.'), t('It does not start any more? See "If the PC does not start any more" below.')]
      : [t('Nothing has to be saved with **F10** for this.'), t('To leave the BIOS without changing anything else, press **Esc** until it asks "Quit without saving?", then choose **Yes**.')],
  });
  return steps;
}

/** The steps for some choices from opening the BIOS to saving them. @param {Firmware} fw @param {Choice[]} choices @param {boolean} byMenu see buildGuide @param {string} [missed] what to do when the key was tapped too late @returns {Step[]} */
export function partSteps(fw, choices, byMenu, missed = t('Windows came up instead? Restart (not "Shut down") and start tapping earlier.')) {
  const sorted = inMenuOrder(fw, choices, byMenu);
  /** @type {Step[]} */ const steps = [];
  steps.push({
    kind: 'enter', text: t('Restart the PC. As soon as the screen goes dark, tap **{key}** again and again until the BIOS opens.', { key: keyName(fw.enterKey) }),
    notes: [missed], keys: [fw.enterKey],
  });
  /** @type {(ez: boolean) => Step} */
  const mode = (ez) => ({
    kind: 'mode', text: ez ? t('Does your screen look like this? Press **F7** to change to EZ Mode.') : t('Does your screen look like this? Press **F7** to change to the advanced page.'),
    notes: [ez ? t('If you see "EZ Mode" with switches at the bottom already, just go on.') : t('If you see the big SETTINGS and OC tiles already, just go on.')], keys: ['F7'], target: 'F7', image: ez ? 'main' : 'ez', box: [690, 2, 220, 24],
  });
  /** @type {string | null} */ let open = null;
  for (const choice of sorted) {
    const button = buttonFor(choice, byMenu);
    const to = button ? 'ez-mode' : choice.setting.menu;
    const ez = to === 'ez-mode';
    if (open === null || (open === 'ez-mode' && !ez)) steps.push(mode(ez));
    steps.push(...walk(fw, open === 'ez-mode' ? null : open, to), ...(button ? press(choice, button) : change(fw, choice, sorted)));
    open = to;
  }
  const saves = sorted.some((c) => c.setting.kind !== 'action' || c.setting.save);
  if (saves) {
    const list = sorted.map((c) => `**${c.setting.name}**${c.value === null || buttonFor(c, true) ? '' : `: ${c.value}`}`); // how the BIOS writes a value that only the button has is not known
    const own = sorted.every((c) => c.setting.kind !== 'action');
    steps.push({
      kind: 'save', text: t('Press **F10**. Check the list of changes, then choose **Yes**.'),
      notes: [...(own ? [t('The list should only show: {list}.', { list: list.join(', ') }), t('Something else in the list? Choose **No** and look at it again. A setting that already had the right value is not in the list.')] : []), t('The PC then restarts.')],
      keys: ['F10', 'Enter'], target: 'Yes', image: 'save-question', box: [390, 485, 139, 32],
    });
  }
  return steps;
}

/**
 * How much of a guide is shown on real pictures: every step, all but the list of values, or only a part of the way.
 * @param {Step[]} steps @returns {'full' | 'list-drawn' | 'path-only'}
 */
export function coverage(steps) {
  const missing = steps.filter((s) => !s.image && !['warn', 'enter', 'done'].includes(s.kind));
  if (!missing.length) return 'full';
  return missing.every((s) => s.kind === 'value' || s.kind === 'question') ? 'list-drawn' : 'path-only';
}

const VIEW = { w: 430, h: 330 };

/** The part of a picture to show on a phone, and the side the arrow comes from. @param {Box} box @param {{ w: number, h: number }} image @param {number} [row] this far to the left has to be visible too */
export function closeUp([x, y, w, h], image, row) {
  const arrow = x >= 70 ? 'left' : 'right';
  const margin = 12;
  const scale = Math.max(1, (h + 20) / VIEW.h, row === undefined ? 1 : (x + w - row + 2 * margin) / VIEW.w); // a long list or line has to fit as a whole
  const view = { w: VIEW.w * scale, h: VIEW.h * scale };
  const wide = w > view.w - 80;
  const x0 = row !== undefined ? row - margin : wide || arrow === 'right' ? x - 70 : x + w / 2 - view.w / 2 - 30;
  const y0 = y + h / 2 - view.h / 2;
  return { arrow, ...view, x: Math.max(0, Math.min(x0, image.w - view.w)), y: Math.max(0, Math.min(y0, image.h - view.h)) };
}
