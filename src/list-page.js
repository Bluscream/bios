/** /bios/: first the settings, then the boards that can change them. */
import { catalogue, check } from './boards.js';
import { showBrowse } from './browse-view.js';
import { byId, getJson, h, wireTheme } from './dom.js';
import { readLink, writeLink } from './guide.js';

/**
 * @typedef {import('./guide.js').Firmware} Firmware
 * @typedef {import('./guide.js').Choice} Choice
 * @typedef {import('./boards.js').Reason} Reason
 */

/** @type {Record<Reason, { badge: string, text: (name: string, value: string | null) => string }>} */
const REASONS = {
  hidden: { badge: 'Not changeable', text: (name) => `${name} is in the BIOS file, but the board did not show it.` },
  unsupported: { badge: 'Not supported', text: (name) => `The board does not support ${name}.` },
  'no-value': { badge: 'Not this value', text: (name, value) => `${name} is there, but without ${value}.` },
  unknown: { badge: 'Not in the guide', text: (name) => `We do not know ${name} on this board. It may be missing or have another name.` },
};

/** @param {Firmware} fw @param {string} link */
const address = (fw, link) => `${encodeURIComponent(fw.id)}/${link}`;

/** @param {Firmware} fw */
const title = (fw) => [h('strong', {}, fw.board), h('span', { class: 'hint' }, `${fw.boardCode} · BIOS ${fw.id} · ${fw.biosDate}`)];

/** First manual of each board. @type {Map<string, string>} */ const manuals = new Map();

/** @param {Firmware} fw */
const manual = (fw) => { const id = manuals.get(fw.id); return id && h('p', { class: 'manual' }, h('a', { href: `manuals/#${encodeURIComponent(id)}` }, 'Manual of this board')); };

/** @param {Firmware[]} firmwares @param {Choice[]} choices */
function boardList(firmwares, choices) {
  if (!choices.length) {
    return [h('p', { class: 'hint' }, 'Choose a setting above first. Or open a board to look through its menus:'),
      h('ul', { class: 'cards' }, ...firmwares.map((fw) => h('li', {}, h('a', { class: 'panel card', href: address(fw, '') }, ...title(fw)))))];
  }
  const checked = firmwares.map((fw) => ({ fw, ...check(fw, choices) }));
  const good = checked.filter((c) => !c.fails.length);
  const bad = checked.filter((c) => c.fails.length);
  return [
    h('p', { class: 'hint' }, 'The BIOS version is on the first page of the BIOS. In Windows it is in the System Information app.'),
    good.length ? h('ul', { class: 'cards' }, ...good.map(({ fw, works }) => h('li', {}, h('a', { class: 'panel card', href: address(fw, writeLink(works)) }, ...title(fw), h('span', { class: 'go' }, 'Open guide ›')), manual(fw))))
      : h('p', {}, choices.length > 1 ? 'No board in this guide can change all of this.' : 'No board in this guide can change this.'),
    ...(bad.length ? [h('h3', { class: 'divider' }, 'Not possible on these boards, or only in part'), h('ul', { class: 'cards' }, ...bad.map(({ fw, works, fails }) => h('li', { class: 'panel card off' },
      ...title(fw),
      ...fails.map(({ choice, reason }) => h('p', { class: 'reason' }, h('span', { class: 'badge risk' }, REASONS[reason].badge), ` ${REASONS[reason].text(choice.setting.name, choice.value)}`)),
      h('p', {}, works.length ? h('a', { href: address(fw, writeLink(works)) }, `Open the guide for the rest: ${works.map((c) => c.setting.name).join(', ')}`)
        : h('a', { href: address(fw, '') }, 'Look through the menus of this board')))))] : []),
  ];
}

wireTheme();
const app = byId('app');
try {
  const entries = /** @type {{ id: string }[]} */ (await getJson('firmwares.json'));
  const firmwares = /** @type {Firmware[]} */ (await Promise.all(entries.map((e) => getJson(`${encodeURIComponent(e.id)}/data.json`))));
  for (const m of /** @type {{ id: string, firmwares: string[] }[]} */ (await getJson('manuals/index.json').catch(() => []))) for (const id of m.firmwares) if (!manuals.has(id)) manuals.set(id, m.id);
  const fw = catalogue(firmwares);
  const list = h('div', { class: 'boards' });
  const boards = h('section', { class: 'panel', id: 'boards' }, h('h2', { tabindex: '-1' }, 'Which board and BIOS do you have?'), list);
  const show = () => {
    const { choices, problems } = readLink(fw, location.hash);
    showBrowse({ fw, app, signal: new AbortController().signal, start: { boards, changed: (now) => {
      list.replaceChildren(...boardList(firmwares, now));
      history.replaceState(null, '', now.length ? writeLink(now) : location.pathname + location.search);
    } } }, choices, problems);
  };
  addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
  show();
} catch (error) {
  app.replaceChildren(h('p', { class: 'panel error' }, `The guide could not be loaded. Reload the page to try again. (${String(error)})`));
}
