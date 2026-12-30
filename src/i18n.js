/**
 * Languages of the pages. The English text is the key, lang/<language>.json holds the others, and a missing text stays English.
 * Names from the BIOS are never translated: the screens and pictures show them in English.
 */
export const LANGUAGES = /** @type {Record<string, string>} */ ({ en: 'English', de: 'Deutsch', es: 'Español', fr: 'Français', ru: 'Русский' });
const KEY = 'bios-guide:language';

/** @type {Record<string, string>} */ let words = {};
export let language = 'en';

/** Text in the chosen language; {name} is replaced by the value with that name. @param {string} text @param {Record<string, string | number>} [values] */
export function t(text, values = {}) {
  return (words[text] ?? text).replace(/\{(\w+)\}/g, (all, name) => String(values[name] ?? all));
}

/** For the tests, and for loading. @param {string} name @param {Record<string, string>} texts */
export function setLanguage(name, texts) {
  language = name;
  words = texts;
}

/** From the address, the address of an earlier page in this tab, the last choice, or the browser. */
function wanted() {
  const known = Object.keys(LANGUAGES); // not "in": ?lang=constructor is in every object
  const linked = new URLSearchParams(location.search).get('lang');
  /** @type {(string | null)[]} */ let saved = [];
  try {
    if (linked && known.includes(linked)) sessionStorage.setItem(KEY, linked); // a shared link counts for this tab only, not as a choice
    saved = [sessionStorage.getItem(KEY), localStorage.getItem(KEY)];
  } catch {
    // Storage is blocked: use the language of the browser.
  }
  return [linked, ...saved, ...navigator.languages.map((l) => l.slice(0, 2))].find((l) => l && known.includes(l)) ?? 'en';
}

/** @param {string} name */
export function chooseLanguage(name) {
  const url = new URL(location.href);
  url.searchParams.delete('lang');
  try {
    sessionStorage.removeItem(KEY);
    localStorage.setItem(KEY, name);
  } catch {
    url.searchParams.set('lang', name); // storage is blocked: keep it in the address
  }
  history.replaceState(null, '', url);
  location.reload();
}

if (typeof document !== 'undefined') { // all other modules wait for this
  const name = wanted();
  if (name !== 'en') {
    try {
      const response = await fetch(new URL(`../lang/${name}.json`, import.meta.url));
      if (response.ok) setLanguage(name, await response.json());
    } catch (error) {
      console.warn('The texts could not be loaded, the page stays English.', error);
    }
  }
  document.documentElement.lang = language;
}
