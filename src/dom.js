/** Small helpers for building pages without HTML strings, plus the parts that all pages share. */
import { LANGUAGES, chooseLanguage, language, t } from './i18n.js';

/** @typedef {Node | string | null | false | undefined} Child */

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, string | number | boolean | EventListener>} [props] attributes; "on..." adds a listener
 * @param {...Child} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') node.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean') node.toggleAttribute(name, value);
    else node.setAttribute(name, String(value));
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** Turns **marked** words into bold text. @param {string} text @returns {Node[]} */
export const rich = (text) => text.split('**').map((part, i) => (i % 2 ? h('strong', {}, part) : document.createTextNode(part)));

/** @param {string} id */
export function byId(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} is missing`);
  return node;
}

/** Copies a text and shows it on the button. @param {HTMLButtonElement} button @param {string} text */
export async function copy(button, text) {
  const label = button.dataset.label ?? button.textContent ?? '';
  button.dataset.label = label;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = t('Copied');
  } catch (error) {
    if (!(error instanceof DOMException) && !(error instanceof TypeError)) throw error;
    window.prompt(t('Copy this link:'), text); // no clipboard access, for example without https
  }
  setTimeout(() => { button.textContent = label; }, 1500);
}

/** @param {string} url @returns {Promise<unknown>} */
export async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

const SYSTEM_DARK = matchMedia('(prefers-color-scheme: dark)');

/** Translates the fixed texts of the page and adds the list of languages. */
export function wireHeader() {
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t(node.textContent ?? '');
  const list = h('select', { class: 'input language', 'aria-label': t('Language'), title: t('Language') }, ...Object.entries(LANGUAGES).map(([id, name]) => h('option', { value: id, lang: id, selected: id === language }, name)));
  list.addEventListener('change', () => chooseLanguage(list.value));
  byId('btnTheme').before(list);
  wireTheme();
}

/** Light/dark button. The page follows the system until a person wants the other mode; that choice is kept, see theme.js. */
function wireTheme() {
  const button = byId('btnTheme');
  const isDark = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : SYSTEM_DARK.matches);
  const sync = () => {
    button.textContent = isDark() ? '☀' : '☾';
    button.title = isDark() ? t('Switch to light mode') : t('Switch to dark mode');
    button.setAttribute('aria-label', button.title); // the label in the HTML is English and wins over the title
  };
  button.addEventListener('click', () => {
    const dark = !isDark();
    const own = dark !== SYSTEM_DARK.matches; // the same as the system: follow it again
    if (own) document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    else delete document.documentElement.dataset.theme;
    try {
      if (own) localStorage.setItem('bios-guide:theme', dark ? 'dark' : 'light');
      else localStorage.removeItem('bios-guide:theme');
    } catch {
      // Storage is blocked: the choice counts until the page is left.
    }
    sync();
  });
  SYSTEM_DARK.addEventListener('change', sync);
  sync();
}
