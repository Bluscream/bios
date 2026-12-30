/** /bios/: first the settings, then the boards that can change them. */
import { catalogue, check } from './boards.js';
import { showBrowse } from './browse-view.js';
import { byId, getJson, h, wireHeader } from './dom.js';
import { goalLink, onBoard, readGoal } from './goals.js';
import { readLink, writeLink } from './guide.js';
import { t } from './i18n.js';

/**
 * @typedef {import('./guide.js').Firmware} Firmware
 * @typedef {import('./guide.js').Choice} Choice
 * @typedef {import('./boards.js').Reason} Reason
 */

/** @type {Record<Reason, { badge: string, text: (name: string, value: string | null) => string }>} */
const REASONS = {
  hidden: { badge: t('Not changeable'), text: (name) => t('{name} is in the BIOS file, but the board did not show it.', { name }) },
  unsupported: { badge: t('Not supported'), text: (name) => t('The board does not support {name}.', { name }) },
  'no-value': { badge: t('Not this value'), text: (name, value) => t('{name} is there, but without {value}.', { name, value: value ?? '' }) },
  unknown: { badge: t('Not in the guide'), text: (name) => t('We do not know {name} on this board. It may be missing or have another name.', { name }) },
};

/** @param {Firmware} fw @param {string} link */
const address = (fw, link) => `${encodeURIComponent(fw.id)}/${link}`;

/** @param {Firmware} fw */
const title = (fw) => [h('strong', {}, fw.board), h('span', { class: 'hint' }, `${fw.boardCode} · BIOS ${fw.id} · ${fw.biosDate}`)];

/** First manual of each board. @type {Map<string, string>} */ const manuals = new Map();

/** @param {Firmware} fw */
const manual = (fw) => { const id = manuals.get(fw.id); return id && h('p', { class: 'manual' }, h('a', { href: `manuals/#${encodeURIComponent(id)}` }, t('Manual of this board'))); };

/** @param {Firmware[]} firmwares @param {Choice[]} choices */
function boardList(firmwares, choices) {
  if (!choices.length) {
    return [h('p', { class: 'hint' }, t('Choose a setting above first. Or open a board to look through its menus:')),
      h('ul', { class: 'cards' }, ...firmwares.map((fw) => h('li', {}, h('a', { class: 'panel card', href: address(fw, '') }, ...title(fw)))))];
  }
  const checked = firmwares.map((fw) => ({ fw, ...check(fw, choices) }));
  const good = checked.filter((c) => !c.fails.length);
  const bad = checked.filter((c) => c.fails.length);
  return [
    h('p', { class: 'hint' }, t('The BIOS version is on the first page of the BIOS. In Windows it is in the System Information app.')),
    good.length ? h('ul', { class: 'cards' }, ...good.map(({ fw, works }) => h('li', {}, h('a', { class: 'panel card', href: address(fw, writeLink(works)) }, ...title(fw), h('span', { class: 'go' }, `${t('Open guide')} ›`)), manual(fw))))
      : h('p', {}, choices.length > 1 ? t('No board in this guide can change all of this.') : t('No board in this guide can change this.')),
    ...(bad.length ? [h('h3', { class: 'divider' }, t('Not possible on these boards, or only in part')), h('ul', { class: 'cards' }, ...bad.map(({ fw, works, fails }) => h('li', { class: 'panel card off' },
      ...title(fw),
      ...fails.map(({ choice, reason }) => h('p', { class: 'reason' }, h('span', { class: 'badge risk' }, REASONS[reason].badge), ` ${REASONS[reason].text(choice.setting.name, choice.value)}`)),
      h('p', {}, works.length ? h('a', { href: address(fw, writeLink(works)) }, `${t('Open the guide for the rest')}: ${works.map((c) => c.setting.name).join(', ')}`)
        : h('a', { href: address(fw, '') }, t('Look through the menus of this board'))))))] : []),
  ];
}

/** The boards for a whole goal. @param {Firmware[]} firmwares @param {import('./goals.js').Goal} goal */
function goalBoards(firmwares, goal) {
  const checked = firmwares.map((fw) => ({ fw, missing: onBoard(fw, goal).missing.map((i) => i.name) }));
  return [h('p', {}, h('strong', {}, goal.name())), h('ul', { class: 'cards' }, ...checked.map(({ fw, missing }) => h('li', missing.length ? { class: 'panel card off' } : {}, ...(missing.length
    ? [...title(fw), h('p', { class: 'reason' }, t('Missing in its guide: {list}.', { list: missing.join(', ') }))]
    : [h('a', { class: 'panel card', href: address(fw, goalLink(goal)) }, ...title(fw), h('span', { class: 'go' }, `${t('Open guide')} ›`)), manual(fw)]))))];
}

const CALM = matchMedia('(prefers-reduced-motion: reduce)');
/** @type {AbortController | undefined} */ let settling;

/** Brings the choice of the board to the top of the window and puts the focus on its heading. @param {HTMLElement} boards @param {boolean} glide move there visibly, for a click */
function toBoards(boards, glide) {
  settling?.abort();
  boards.querySelector('h2')?.focus({ preventScroll: true });
  boards.scrollIntoView({ behavior: glide && !CALM.matches ? 'smooth' : 'auto', block: 'start' });
}

/**
 * Opens the page at the choice of the board, without a glide: the reader has not seen the page yet.
 * For a while it lines the page up again when the layout still moves, for example when the style sheet or a text comes late.
 * It stops as soon as the reader touches the page, so it never pulls anyone back.
 * @param {HTMLElement} boards
 */
function openAtBoards(boards) {
  toBoards(boards, false);
  const own = new AbortController();
  settling = own;
  const watcher = new ResizeObserver(() => boards.scrollIntoView({ block: 'start' }));
  watcher.observe(document.body);
  const timer = setTimeout(() => own.abort(), 3000);
  own.signal.addEventListener('abort', () => {
    watcher.disconnect();
    clearTimeout(timer);
  });
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, () => own.abort(), { passive: true, signal: own.signal });
}

wireHeader();
const app = byId('app');
try {
  const manualList = getJson('manuals/index.json').catch(() => []); // asked for now, so it loads next to the boards and not after them
  const entries = /** @type {{ id: string }[]} */ (await getJson('firmwares.json'));
  const firmwares = /** @type {Firmware[]} */ (await Promise.all(entries.map((e) => getJson(`${encodeURIComponent(e.id)}/data.json`))));
  for (const m of /** @type {{ id: string, firmwares: string[] }[]} */ (await manualList)) for (const id of m.firmwares) if (!manuals.has(id)) manuals.set(id, m.id);
  const fw = catalogue(firmwares);
  const list = h('div', { class: 'boards' });
  const boards = h('section', { class: 'panel', id: 'boards' }, h('h2', { tabindex: '-1' }, t('Which board and BIOS do you have?')), list);
  let ready = false; // the address names its settings and has no problem that must be answered first, at the top of the page
  /** Shows what the address asks for. An address that is ready goes straight on to the boards; a click on the page never comes here. */
  const show = () => {
    const asked = readGoal(location.hash);
    let goal = asked?.goal; // until a setting is chosen
    /** @type {ReturnType<typeof readLink>} */ const { choices, problems } = asked ? { choices: [], problems: goal ? [] : [{ kind: 'unknown-goal', input: asked.input, suggestions: [] }] } : readLink(fw, location.hash);
    ready = (choices.length > 0 || goal !== undefined) && !problems.length; // read before the page puts the settings it understood back into the address
    showBrowse({ fw, app, signal: new AbortController().signal, goal, start: { boards, toBoards: () => toBoards(boards, true), changed: (now) => {
      if (now.length) goal = undefined;
      list.replaceChildren(...(goal ? goalBoards(firmwares, goal) : boardList(firmwares, now)));
      history.replaceState(null, '', goal ? goalLink(goal) : now.length ? writeLink(now) : location.pathname + location.search);
    } } }, choices, problems);
    history.scrollRestoration = ready ? 'manual' : 'auto'; // else the browser would move the page once more after a step back
    if (ready) openAtBoards(boards);
  };
  addEventListener('hashchange', () => {
    show();
    if (!ready) scrollTo(0, 0);
  });
  addEventListener('pageshow', (event) => { if (event.persisted && ready) openAtBoards(boards); }); // a step back that brings the page out of the browser's memory runs no script again
  show();
} catch (error) {
  app.replaceChildren(h('p', { class: 'panel error' }, `${t('The guide could not be loaded. Reload the page to try again.')} (${String(error)})`));
}
