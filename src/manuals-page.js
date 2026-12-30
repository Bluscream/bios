/** /bios/manuals/: all manuals with their chapters, and a search through their text. */
import { byId, getJson, h, wireTheme } from './dom.js';
import { searchManual } from './manual-search.js';
import { openManual } from './manual-view.js';

/**
 * @typedef {import('./manual-search.js').Section} Section
 * @typedef {{
 *   id: string, title: string, languages: string, board: string, boardCode: string, version: string, date: string, pages: number, bytes: number,
 *   source: string, firmwares: string[], parts: { lang: string, name: string, page: number }[], chapters: { title: string, page: number, sub?: boolean }[]
 * }} Manual
 * @typedef {Manual & { size: [number, number], sections: Section[], text: string[] }} FullManual
 */

/** @param {Manual} manual @param {number} page */
const language = (manual, page) => manual.parts.findLast((p) => page >= p.page)?.lang ?? 'en';

/** @param {Manual} manual @param {{ title: string, page: number, top?: number, bottom?: number }} place @param {string} text */
function place(manual, place, text) {
  const { title, page, top, bottom } = place;
  const ref = { manual: manual.id, lang: language(manual, page), page, title, ...(top !== undefined && bottom !== undefined ? { top, bottom } : {}) };
  return h('button', { class: 'link', type: 'button', onclick: () => openManual('', [ref], manual.pages) }, text);
}

/** @param {Manual} manual */
function card(manual) {
  const file = `${encodeURIComponent(manual.id)}.pdf`;
  const chapters = h('ul', { class: 'chapters' }, ...manual.chapters.map((c) => h('li', c.sub ? { class: 'sub' } : {}, place(manual, c, c.title), h('span', { class: 'hint' }, ` page ${c.page}`))));
  const found = h('div', { 'aria-live': 'polite' });
  /** @type {Promise<FullManual> | undefined} */ let full;
  let turn = 0;
  const box = h('input', { class: 'input', type: 'search', autocomplete: 'off', spellcheck: 'false', placeholder: 'JBAT1, XMP, M.2 ...', oninput: () => void find() });

  async function find() {
    const query = box.value.trim();
    const own = ++turn;
    chapters.hidden = query.length > 1;
    if (query.length < 2) return void found.replaceChildren();
    try {
      full ??= /** @type {Promise<FullManual>} */ (getJson(`${encodeURIComponent(manual.id)}.json`)); // only loaded when someone searches
      const { sections, text } = await full;
      if (own !== turn) return undefined; // a newer search is running
      const hits = searchManual(sections, text, query);
      found.replaceChildren(h('p', { class: 'hint' }, hits.length ? `${hits.length} found` : 'Nothing found.'),
        h('ul', { class: 'chapters' }, ...hits.slice(0, 40).map((hit) => h('li', {}, place(manual, hit, hit.title), h('span', { class: 'hint' }, ` page ${hit.page}`), hit.snippet && h('p', { class: 'hint' }, hit.snippet)))));
    } catch (error) {
      full = undefined;
      found.replaceChildren(h('p', { class: 'hint error' }, `The index could not be loaded. (${String(error)})`));
    }
    return undefined;
  }

  return h('section', { class: 'panel', id: manual.id },
    h('h2', {}, `${manual.board}: ${manual.title}`),
    h('p', { class: 'hint' }, `${manual.languages} · version ${manual.version} · ${manual.date} · ${manual.pages} pages · ${(manual.bytes / 1e6).toFixed(1)} MB`),
    h('div', { class: 'chips' }, h('a', { class: 'btn', href: file }, 'Open PDF'), h('a', { class: 'btn btn-ghost', href: manual.source, rel: 'noopener' }, 'Original from the maker'),
      ...manual.firmwares.map((id) => h('a', { class: 'btn btn-ghost', href: `../${encodeURIComponent(id)}/` }, `BIOS guide ${id}`))),
    h('label', { class: 'field' }, h('span', {}, 'Search in this manual'), box), found, chapters);
}

wireTheme();
try {
  byId('list').replaceChildren(.../** @type {Manual[]} */ (await getJson('index.json')).map(card));
  if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
} catch (error) {
  byId('list').replaceChildren(h('p', { class: 'panel error' }, `The list could not be loaded. Reload the page to try again. (${String(error)})`));
}
