/** Shows a page of a manual over the page that is open, with the section marked. Works on phones too, where PDF links often open page 1. */
import { h } from './dom.js';

/**
 * @typedef {{ manual: string, lang: string, page: number, title: string, top?: number, bottom?: number }} Ref a place in a manual
 */

const LANGUAGES = /** @type {Record<string, string>} */ ({ en: 'English', de: 'Deutsch', fr: 'Français', ru: 'Русский' });

/** The place in the language of the reader, else the first one. @param {Ref[]} refs */
export const preferred = (refs) => refs.find((r) => navigator.languages.some((l) => l.startsWith(r.lang))) ?? refs[0];

/** @param {string} base address of the manuals folder @param {Ref[]} refs the same section in one or more languages @param {number} [pages] number of pages, if known */
export function openManual(base, refs, pages = Infinity) {
  const start = preferred(refs);
  if (!start) return;
  let ref = start;
  let { page } = ref;
  const title = h('h2', {});
  const frame = h('div', { class: 'manual-page' });
  const count = h('span', { class: 'count' });
  const pdf = h('a', { class: 'btn btn-ghost small', target: '_blank', rel: 'noopener' }, 'Open PDF');
  const back = h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': 'Page before', onclick: () => turn(-1) }, '‹');
  const next = h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': 'Next page', onclick: () => turn(1) }, '›');
  const languages = refs.length > 1 ? h('div', { class: 'chips' }) : null;
  const dialog = h('dialog', { class: 'manual-dialog', 'aria-label': 'Manual', onclose: () => dialog.remove(), onclick: (event) => { if (event.target === dialog) dialog.close(); } },
    h('div', { class: 'manual-head' }, title, h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, '✕')),
    languages, frame, h('div', { class: 'manual-foot' }, back, count, next, pdf));

  /** @param {number} by */
  function turn(by) {
    page = Math.min(Math.max(page + by, 1), pages);
    draw();
  }

  function draw() {
    const own = page === ref.page;
    const file = `${base}${encodeURIComponent(ref.manual)}`;
    title.textContent = ref.title;
    count.textContent = `Page ${page}`;
    pdf.href = `${file}.pdf#page=${page}`;
    back.disabled = page <= 1;
    next.disabled = page >= pages;
    const mark = own && ref.top !== undefined && ref.bottom !== undefined ? h('div', { class: 'manual-mark', style: `top:${ref.top * 100}%;height:${(ref.bottom - ref.top) * 100}%` }) : null;
    const image = h('img', { src: `${file}/${String(page).padStart(3, '0')}.webp`, alt: `Page ${page} of the manual. The PDF has the same page as text.` });
    image.addEventListener('error', () => { page = ref.page; frame.replaceChildren(h('p', { class: 'hint' }, 'There is no such page.')); });
    image.addEventListener('load', () => mark?.scrollIntoView({ block: 'center' }));
    frame.replaceChildren(h('div', { class: 'manual-sheet' }, image, mark)); // the sheet is as high as the picture, the frame only as high as the window
    languages?.replaceChildren(...refs.map((r) => h('button', { class: `chip${r === ref ? ' on' : ''}`, type: 'button', 'aria-pressed': String(r === ref), onclick: () => { ref = r; ({ page } = r); draw(); } }, LANGUAGES[r.lang] ?? r.lang)));
  }

  dialog.addEventListener('keydown', (event) => {
    event.stopPropagation(); // the arrow keys must not move the guide behind it
    if (event.key === 'ArrowRight') turn(1);
    else if (event.key === 'ArrowLeft') turn(-1);
  });
  document.body.append(dialog);
  draw();
  dialog.showModal();
}

/** A button for a section. @param {string} base @param {Ref[]} refs @param {string} [label] */
export function manualButton(base, refs, label = 'Manual') {
  const ref = preferred(refs);
  if (!ref) return null;
  const name = ref.title.replace(/\s*\[[^\]]*\]|\s*\*$/g, '');
  return h('p', { class: 'manual' }, h('button', { class: 'link', type: 'button', onclick: () => openManual(base, refs) }, `📖 ${label}: ${name}, page ${ref.page}`));
}
