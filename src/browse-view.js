/** Search, menus and the picker that builds a link. */
import { copy, h } from './dom.js';
import { goalLink, searchGoals } from './goals.js';
import { buildGuide, coverage, findValue, manualFor, menuPath, menuText, needsValue, rangeText, search, slug, writeLink } from './guide.js';
import { t } from './i18n.js';
import { manualButton } from './manual-view.js';

/**
 * @typedef {import('./guide.js').Firmware} Firmware
 * @typedef {import('./guide.js').Setting} Setting
 * @typedef {import('./guide.js').Choice} Choice
 * @typedef {import('./guide.js').Problem} Problem
 * @typedef {{ boards: HTMLElement, changed: (choices: Choice[]) => void, toBoards: () => void }} Start the start page: settings of all boards, then the boards
 * @typedef {{ fw: Firmware, app: HTMLElement, signal: AbortSignal, start?: Start, goal?: import('./goals.js').Goal | undefined }} View goal: the one that the start page looks for boards for
 */

const COVERAGE = { full: t('Pictures'), 'list-drawn': t('Pictures, value list drawn'), 'path-only': t('No picture of this line') };
const COMMON = ['extreme-memory-profile-xmp', 're-size-bar-support', 'fast-boot', 'secure-boot', 'security-device-support', 'intel-virtualization-tech', 'network-stack', 'restore-after-ac-power-loss'];

/** @param {View} view @param {Choice[]} start choices from the link @param {Problem[]} problems */
export function showBrowse({ fw, app, start: all, goal }, start, problems) {
  document.title = all ? t('BIOS guides') : `${t('BIOS guide')}: ${fw.board}`;
  /** @type {Map<string, Choice>} */ const picked = new Map(start.map((c) => [c.setting.id, c]));
  const tray = h('div', { class: 'tray', role: 'region', 'aria-label': t('Chosen settings') });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });

  function drawTray() {
    const choices = [...picked.values()];
    tray.hidden = !choices.length;
    all?.changed(choices);
    const link = writeLink(choices);
    const copyButton = h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => void copy(copyButton, new URL(link, location.href).href) }, t('Copy link'));
    tray.replaceChildren(
      h('ul', { class: 'chips' }, ...choices.map((c) => h('li', {}, h('button', {
        class: 'chip on', type: 'button', 'aria-label': t('Remove {name}', { name: c.setting.name }),
        onclick: () => { picked.delete(c.setting.id); redraw(); },
      }, `${c.setting.name}${c.value === null ? '' : `: ${c.value}`} ×`)))),
      h('div', { class: 'tray-actions' }, copyButton, all
        ? h('button', { class: 'btn', type: 'button', onclick: all.toBoards }, t('Choose your board'))
        : h('a', { class: 'btn', href: link }, t('Open guide'))),
    );
  }

  /** @param {Setting} setting @param {string | null} value */
  function pick(setting, value) {
    const old = picked.get(setting.id);
    if (setting.kind === 'action' || [...picked.values()].some((c) => c.setting.kind === 'action')) picked.clear(); // actions get a guide of their own
    if (old && old.value === value) picked.delete(setting.id);
    else picked.set(setting.id, { setting, value });
    redraw();
  }

  /** @param {Setting} setting */
  function values(setting) {
    const now = picked.get(setting.id);
    const open = Boolean(now) && now?.value === null;
    /** Chooses the setting without a value: the guide then shows what can be set. @param {string} label */
    const alone = (label) => h('button', { class: `chip${open ? ' on' : ''}`, type: 'button', 'aria-pressed': String(open), 'data-pick': setting.id, onclick: () => pick(setting, null) }, label);
    if (!needsValue(setting)) return h('div', { class: 'chips' }, alone(t('Choose this')));
    if (setting.options) {
      return h('div', { class: 'chips' }, alone(t('Any value')), ...setting.options.map((o) => h('button', {
        class: `chip${now?.value === o ? ' on' : ''}`, type: 'button', 'aria-pressed': String(now?.value === o), 'data-pick': `${setting.id}=${slug(o)}`, onclick: () => pick(setting, o),
      }, o)));
    }
    const range = rangeText(setting);
    const error = h('span', { class: 'hint error', role: 'alert' });
    const input = h('input', { class: 'input', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: now?.value ?? '', placeholder: t('Auto, or {range}', { range }), 'aria-label': t('Value for {name}', { name: setting.name }) });
    const take = h('button', { class: 'btn btn-ghost', type: 'submit' }, t('Choose'));
    return h('form', { class: 'number', onsubmit: (event) => {
      event.preventDefault();
      const value = findValue(setting, input.value);
      if (value === null) error.textContent = t('Type Auto, or {range}.', { range });
      else pick(setting, value);
    } }, alone(t('Any value')), input, take, error);
  }

  /** Other names of a setting, and its menu when two settings have the same name. @param {Setting} setting */
  function under(setting) {
    const twice = fw.settings.some((s) => s !== setting && s.name === setting.name);
    /** @param {string} label @param {string[]} [names] */ const list = (label, names) => names?.length && `${label}: ${names.join(', ')}`;
    const text = [list(t('Also called'), setting.aliases), list('AMD', setting.amd), list('Intel', setting.intel), list(t('Similar'), setting.similar), twice && setting.where].filter(Boolean).join(' · ');
    return text ? h('span', { class: 'hint path' }, text) : null;
  }

  /** @param {Setting} setting @param {boolean} withPath */
  function entry(setting, withPath) {
    const sample = { setting, value: setting.options?.[0] ?? (needsValue(setting) ? 'Auto' : null) };
    const now = picked.get(setting.id);
    const details = h('details', { class: 'setting', name: withPath ? 'found' : 'menu' },
      h('summary', {}, h('span', { class: 'name' }, setting.name), now && h('span', { class: 'badge on' }, now.value ?? (needsValue(setting) ? t('Any value') : t('Chosen'))), setting.risk && h('span', { class: 'badge risk' }, t('Risky')),
        setting.state && h('span', { class: 'badge' }, t('Not changeable')),
        !all && withPath && h('span', { class: 'hint path' }, menuText(fw, setting.menu)), (all || withPath) && under(setting)));
    details.addEventListener('toggle', () => {
      if (!details.open || details.childElementCount > 1) return;
      details.append(h('div', { class: 'body' }, setting.about && h('p', {}, t(setting.about)), values(setting), !all && h('p', { class: 'hint' }, COVERAGE[coverage(buildGuide(fw, [sample]))]),
        manualButton('../manuals/', manualFor(fw, setting))));
    });
    return details;
  }

  /** @param {string} id @returns {HTMLElement | null} */
  function menuBlock(id) {
    const own = fw.settings.filter((s) => s.menu === id).map((s) => entry(s, false));
    const inner = Object.keys(fw.menus).filter((m) => fw.menus[m]?.parent === id).map(menuBlock).filter((b) => b !== null);
    if (!own.length && !inner.length) return null;
    return h('details', { class: 'menu', 'data-menu': id }, h('summary', {}, fw.menus[id]?.name ?? id), ...inner, ...own);
  }

  const box = h('input', { class: 'input big', type: 'search', id: 'search', autocomplete: 'off', spellcheck: 'false', placeholder: 'XMP, EXPO, TPM, VT-x, SVM ...', oninput: () => drawResults() });
  const menus = h('div', { class: 'menus' });
  const goals = h('div', { class: 'goal-list' });

  function drawResults() {
    const query = box.value.trim();
    const wanted = searchGoals(query);
    const chosen = picked.size ? undefined : goal; // a setting takes the place of the goal
    goals.hidden = !wanted.length;
    goals.replaceChildren(h('h3', {}, t('Whole goals')), h('ul', { class: 'cards goals' }, ...wanted.map((g) => h('li', {}, h('a', { class: `panel card${g === chosen ? ' on' : ''}`, href: goalLink(g), ...(g === chosen ? { 'aria-current': 'true' } : {}) }, h('strong', {}, g.name()), h('span', { class: 'hint' }, g.about()))))));
    const found = query ? search(fw, query) : COMMON.flatMap((id) => fw.settings.find((s) => s.id === id) ?? []);
    results.replaceChildren(
      h('h3', {}, query ? t('{n} found', { n: found.length }) : t('Single settings, often used')),
      ...found.slice(0, 40).map((s) => entry(s, true)),
      ...(found.length > 40 ? [h('p', { class: 'hint' }, t('Only the first 40 are shown. Type more to narrow it down.'))] : []),
      ...(query && !found.length ? [h('p', { class: 'hint' }, t('Nothing found. The setting may have another name, or this board hides it.'))] : []),
    );
  }

  /** Draws again and keeps open what was open. */
  function redraw() {
    const open = new Set([...menus.querySelectorAll('details[open]')].map((d) => d.querySelector('summary .name')?.textContent ?? d.getAttribute('data-menu')));
    const openResults = new Set([...results.querySelectorAll('details[open] .name')].map((n) => n.textContent));
    drawTray();
    drawResults();
    drawMenus();
    for (const d of menus.querySelectorAll('details')) d.open = open.has(d.querySelector('summary .name')?.textContent ?? d.getAttribute('data-menu'));
    for (const d of results.querySelectorAll('details')) d.open = openResults.has(d.querySelector('.name')?.textContent ?? '');
  }
  const drawMenus = () => menus.replaceChildren(...all ? [h('details', { class: 'menu', 'data-menu': 'all' }, h('summary', {}, t('All {n} settings, A to Z', { n: fw.settings.length })), ...fw.settings.map((s) => entry(s, false)))] : Object.keys(fw.menus).filter((id) => menuPath(fw, id).length === 1).map(menuBlock).filter((b) => b !== null));

  /** @param {Problem} problem */
  function explain(problem) {
    const { setting } = problem;
    if (setting && problem.kind === 'locked') {
      return h('div', { class: 'panel notice' }, h('p', {}, h('strong', {}, setting.state === 'unsupported' ? t('The board does not support {name}.', { name: setting.name }) : t('{name} is not changeable on this board.', { name: setting.name }))),
        setting.state === 'hidden' && h('p', { class: 'hint' }, t('It is in the BIOS file, but the board did not show it. It may show up with another processor or BIOS version.')),
        h('p', {}, h('a', { href: `../${writeLink([{ setting, value: null }])}` }, t('Look for other boards'))));
    }
    if (setting && problem.kind === 'alone') return h('div', { class: 'panel notice' }, h('p', {}, t('{name} needs a guide of its own, so it was left out here.', { name: setting.name })), h('p', {}, h('a', { href: writeLink([{ setting, value: null }]) }, t('Open the guide for {name}', { name: setting.name }))));
    if (setting) return h('div', { class: 'panel notice' }, h('p', {}, h('strong', {}, t('{name} has no value "{value}". It can be:', { name: setting.name, value: problem.input }))), values(setting));
    if (problem.kind === 'goal-missing') return h('div', { class: 'panel notice' }, h('p', {}, h('strong', {}, t('This board can not do "{name}".', { name: problem.input }))), h('p', {}, t('Missing in its guide: {list}.', { list: (problem.missing ?? []).join(', ') })));
    if (problem.kind === 'unknown-goal') return h('div', { class: 'panel notice' }, h('p', {}, h('strong', {}, t('There is no goal "{name}". These are there:', { name: problem.input }))), h('ul', { class: 'cards' }, ...searchGoals('').map((g) => h('li', {}, h('a', { href: goalLink(g) }, g.name())))));
    const text = problem.kind === 'ambiguous' ? t('There is more than one "{name}". Which one do you mean?', { name: problem.input }) : t('There is no setting "{name}" in this guide.', { name: problem.input });
    return h('div', { class: 'panel notice' }, h('p', {}, h('strong', {}, text)),
      problem.suggestions.length ? h('p', { class: 'hint' }, problem.kind === 'ambiguous' ? t('They are in different menus:') : t('Did you mean one of these?')) : h('p', { class: 'hint' }, t('It may have another name, or this board hides it. Try the search.')),
      ...problem.suggestions.map((s) => entry(s, true)));
  }

  app.replaceChildren(
    ...problems.map(explain),
    h('section', { class: 'panel' },
      h('h1', {}, t('Which BIOS setting do you want to change?')),
      h('p', { class: 'hint' }, all
        ? t('Choose a setting and a value, then your board. You get a step-by-step guide with pictures. Choose more than one to put them into one guide.')
        : t('Choose a setting and a value. You get a link to a step-by-step guide with pictures. Choose more than one to put them into one guide.')),
      h('label', { class: 'field' }, h('span', {}, t('Search')), box), goals, results, all && menus),
    all ? all.boards : h('section', { class: 'panel' }, h('h2', {}, t('All menus')), menus),
    tray,
  );
  redraw();
}
