/**
 * Search in the index of a manual, without any DOM.
 *
 * @typedef {{ title: string, page: number, top: number, bottom: number, lang: string, level: number }} Section
 * @typedef {{ title: string, page: number, top?: number, bottom?: number, snippet?: string }} Hit
 */

/** @param {string} text */
const plain = (text) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');

/** Sections with the words in their title first, then pages with the words in their text. @param {Section[]} sections @param {string[]} pages @param {string} query @returns {Hit[]} */
export function searchManual(sections, pages, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  /** @type {Hit[]} */ const hits = sections.filter((s) => words.every((w) => plain(s.title).includes(w))).map(({ title, page, top, bottom }) => ({ title, page, top, bottom }));
  const done = new Set(hits.map((h) => h.page));
  pages.forEach((text, i) => {
    const page = i + 1;
    const low = plain(text);
    if (done.has(page) || !words.every((w) => low.includes(w))) return;
    const at = Math.max(0, low.indexOf(words[0] ?? '') - 50);
    const section = sections.filter((s) => s.page <= page && s.level < 3).pop(); // not findLast: browsers from before 2022 lack it
    hits.push({ title: section?.title ?? `Page ${page}`, page, snippet: `${at ? '… ' : ''}${text.slice(at, at + 140).trim()} …` });
  });
  return hits;
}
