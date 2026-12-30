/**
 * Compares boards without any DOM: one list of settings for all boards, and which board can change what.
 *
 * @typedef {import('./guide.js').Firmware} Firmware
 * @typedef {import('./guide.js').Setting} Setting
 * @typedef {import('./guide.js').Choice} Choice
 * @typedef {'hidden' | 'unsupported' | 'no-value' | 'unknown'} Reason
 * @typedef {{ works: Choice[], fails: { choice: Choice, reason: Reason }[] }} Check
 */
import { findSettings, findValue, menuText, namesOf, needsValue } from './guide.js';

const ALL = 'all';

/** The one setting of a board that a setting of another board stands for. @param {Firmware} fw @param {Setting} setting @returns {Setting | undefined} */
export function counterpart(fw, setting) {
  const same = fw.settings.find((s) => s.id === setting.id) ?? (setting.key ? fw.settings.find((s) => s.key === setting.key) : undefined);
  if (same) return same;
  for (const name of namesOf(setting)) {
    const found = findSettings(fw, name);
    if (found.length) return found.length === 1 ? found[0] : undefined;
  }
  return undefined;
}

/** @param {Firmware} fw @returns {Firmware} the settings that the board has but does not let anyone change */
const locked = (fw) => ({ ...fw, settings: fw.locked ?? [] });

/** The same value on another board, also when it has another name there. @param {Setting} setting @param {Choice} choice */
function valueOn(setting, { setting: from, value }) {
  if (value === null) return null;
  for (const name of [value, ...(from.valueAliases?.[value] ?? [])]) {
    const found = findValue(setting, name);
    if (found !== null) return found;
  }
  return null;
}

/** @param {Setting} into @param {Setting} other */
function join(into, other) {
  for (const kind of /** @type {const} */ (['amd', 'intel', 'similar'])) if (other[kind]) into[kind] = [...new Set([...(into[kind] ?? []), ...other[kind]])];
  const names = [other.name, ...(other.aliases ?? [])].filter((n) => !namesOf(into).includes(n));
  if (names.length) into.aliases = [...(into.aliases ?? []), ...names];
  if (into.short || other.short) into.short = { ...other.short, ...into.short };
  if (!into.key && other.key) into.key = other.key;
  if (into.options && other.options) into.options = [...into.options, ...other.options.filter((o) => findValue(into, o) === null)];
  if (into.min !== undefined && other.min !== undefined) into.min = Math.min(into.min, other.min);
  if (into.max !== undefined && other.max !== undefined) into.max = Math.max(into.max, other.max);
  if (!other.state) delete into.state; // at least one board can change it
}

/** All settings of all boards as one list, for the start page. @param {Firmware[]} firmwares @returns {Firmware} */
export function catalogue(firmwares) {
  /** @type {Firmware} */ const all = {
    id: '', vendor: '', board: '', boardCode: '', biosDate: '', enterKey: '', images: {}, risks: {}, settings: [],
    menus: { [ALL]: { name: '', parent: null, images: [], back: [0, 0, 0, 0] } },
  };
  for (const fw of firmwares) {
    const before = { ...all, settings: [...all.settings] }; // settings of one board are never joined with each other
    for (const setting of [...fw.settings, ...(fw.locked ?? [])]) {
      const known = counterpart(before, setting);
      if (known) join(known, setting);
      else all.settings.push({ ...setting, menu: ALL, at: [], where: menuText(fw, setting.menu) });
    }
  }
  all.settings.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  return all;
}

/** What a board can do of the chosen settings. @param {Firmware} fw @param {Choice[]} choices @returns {Check} */
export function check(fw, choices) {
  /** @type {Check} */ const result = { works: [], fails: [] };
  for (const choice of choices) {
    const setting = counterpart(fw, choice.setting);
    if (!setting) {
      result.fails.push({ choice, reason: counterpart(locked(fw), choice.setting)?.state ?? 'unknown' });
      continue;
    }
    const value = needsValue(setting) ? valueOn(setting, choice) : null;
    if (needsValue(setting) && choice.value !== null && value === null) result.fails.push({ choice, reason: 'no-value' });
    else result.works.push({ setting, value }); // without a wanted value, a board fits if it can change the setting at all
  }
  return result;
}
