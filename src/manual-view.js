/** Shows a page of a manual over the page that is open, with the section marked. Works on phones too, where PDF links often open page 1. */
import { h } from './dom.js';
import { LANGUAGES, language, t } from './i18n.js';

/**
 * @typedef {{ manual: string, lang: string, page: number, title: string, top?: number, bottom?: number }} Ref a place in a manual
 */

/** The place in the language of the reader, else the first one. @param {Ref[]} refs */
export const preferred = (refs) => refs.find((r) => r.lang === language) ?? refs[0];

/** @param {string} base address of the manuals folder @param {Ref[]} refs the same section in one or more languages @param {number} [pages] number of pages, if known */
export function openManual(base, refs, pages = Infinity) {
  const start = preferred(refs);
  if (!start) return;
  if (typeof HTMLDialogElement === 'undefined' || !('showModal' in HTMLDialogElement.prototype)) { // browsers from before 2022: the PDF instead
    window.open(`${base}${encodeURIComponent(start.manual)}.pdf#page=${start.page}`, '_blank', 'noopener');
    return;
  }
  const known = pages;
  let ref = start;
  let { page } = ref;
  const title = h('h2', {});
  const frame = h('div', { class: 'manual-page' });
  const count = h('span', { class: 'count' });
  const pdf = h('a', { class: 'btn btn-ghost small', target: '_blank', rel: 'noopener' }, t('Open PDF'));
  const back = h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': t('Page before'), onclick: () => turn(-1) }, '‹');
  const next = h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': t('Next page'), onclick: () => turn(1) }, '›');
  const languages = refs.length > 1 ? h('div', { class: 'chips' }) : null;
  const dialog = h('dialog', { class: 'manual-dialog', 'aria-label': t('Manual'), onclose: () => dialog.remove(), onclick: (event) => { if (event.target === dialog) dialog.close(); } },
    h('div', { class: 'manual-head' }, title, h('button', { class: 'btn btn-ghost small', type: 'button', 'aria-label': t('Close'), onclick: () => dialog.close() }, '✕')),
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
    count.textContent = t('Page {page}', { page });
    pdf.href = `${file}.pdf#page=${page}`;
    back.disabled = page <= 1;
    next.disabled = page >= pages;
    const mark = own && ref.top !== undefined && ref.bottom !== undefined ? h('div', { class: 'manual-mark', style: `top:${ref.top * 100}%;height:${(ref.bottom - ref.top) * 100}%` }) : null;
    const image = h('img', { src: `${file}/${String(page).padStart(3, '0')}.webp`, alt: t('Page {page} of the manual. The PDF has the same page as text.', { page }) });
    const shown = page;
    image.addEventListener('error', () => {
      if (shown !== page) return; // the answer for a page the reader has already left, on a slow line
      if (shown > ref.page) { // behind the last page, which a guide does not know: stay on the one before
        pages = shown - 1;
        turn(0);
      } else frame.replaceChildren(h('p', { class: 'hint' }, t('This page could not be loaded. The PDF has it too.')));
    });
    image.addEventListener('load', () => mark?.scrollIntoView({ block: 'center' }));
    frame.replaceChildren(h('div', { class: 'manual-sheet' }, image, mark)); // the sheet is as high as the picture, the frame only as high as the window
    languages?.replaceChildren(...refs.map((r) => h('button', { class: `chip${r === ref ? ' on' : ''}`, type: 'button', 'aria-pressed': String(r === ref), onclick: () => { ref = r; ({ page } = r); pages = known; draw(); } }, LANGUAGES[r.lang] ?? r.lang)));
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
export function manualButton(base, refs, label = t('Manual')) {
  const ref = preferred(refs);
  if (!ref) return null;
  const name = ref.title.replace(/\s*\[[^\]]*\]|\s*\*$/g, '');
  return h('p', { class: 'manual' }, h('button', { class: 'link', type: 'button', onclick: () => openManual(base, refs) }, t('📖 {label}: {name}, page {page}', { label, name, page: ref.page })));
}
