/** /bios/manuals/: all manuals with their chapters. */
import { byId, getJson, h, wireTheme } from './dom.js';

/**
 * @typedef {{
 *   id: string, title: string, languages: string, board: string, boardCode: string, version: string, date: string, pages: number,
 *   bytes: number, source: string, firmwares: string[], chapters: { title: string, page: number, sub?: boolean }[]
 * }} Manual
 */

/** @param {Manual} manual */
function card(manual) {
  const file = `${encodeURIComponent(manual.id)}.pdf`;
  return h('section', { class: 'panel', id: manual.id },
    h('h2', {}, `${manual.board}: ${manual.title}`),
    h('p', { class: 'hint' }, `${manual.languages} · version ${manual.version} · ${manual.date} · ${manual.pages} pages · ${(manual.bytes / 1e6).toFixed(1)} MB`),
    h('div', { class: 'chips' }, h('a', { class: 'btn', href: file }, 'Open manual'), h('a', { class: 'btn btn-ghost', href: manual.source, rel: 'noopener' }, 'Original from the maker'),
      ...manual.firmwares.map((id) => h('a', { class: 'btn btn-ghost', href: `../${encodeURIComponent(id)}/` }, `BIOS guide ${id}`))),
    h('details', { class: 'menu', open: true }, h('summary', {}, 'Chapters'),
      h('ul', { class: 'chapters' }, ...manual.chapters.map((c) => h('li', c.sub ? { class: 'sub' } : {}, h('a', { href: `${file}#page=${c.page}` }, c.title), h('span', { class: 'hint' }, ` page ${c.page}`))))));
}

wireTheme();
try {
  byId('list').replaceChildren(.../** @type {Manual[]} */ (await getJson('manuals.json')).map(card));
} catch (error) {
  byId('list').replaceChildren(h('p', { class: 'panel error' }, `The list could not be loaded. Reload the page to try again. (${String(error)})`));
}
