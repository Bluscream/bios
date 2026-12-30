/* A classic script in old syntax, on purpose: it must run where the modules do not, and say so instead of "Loading ..." for ever. */
(function () {
  function explain() {
    var hint = document.querySelector('[data-loading]'); // gone as soon as a page has started
    if (hint) hint.textContent = 'This page could not start. Reload it. If that does not help, your browser may be too old: the page needs one from 2022 or newer.';
  }
  if (!('noModule' in HTMLScriptElement.prototype)) document.addEventListener('DOMContentLoaded', explain); // no modules at all
  window.addEventListener('error', explain, true); // a module that cannot be read or loaded; "true" also catches the failed load of a file
})();
