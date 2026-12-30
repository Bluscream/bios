/** /bios/<firmware>/: shows the guide for the settings after the #, or search and menus when there are none. */
import { byId, getJson, h, rich, wireHeader } from './dom.js';
import { showBrowse } from './browse-view.js';
import { showGuide } from './guide-view.js';
import { buildGoal, goalLink, onBoard, readGoal } from './goals.js';
import { buildGuide, readLink, writeLink } from './guide.js';
import { t } from './i18n.js';
import { manualButton } from './manual-view.js';

/** @typedef {import('./guide.js').Firmware} Firmware */

wireHeader();
const app = byId('app');
/** @type {AbortController | undefined} */ let running;

/** What stays below every guide. @param {Firmware} fw */
function about(fw) {
  return h('aside', { class: 'panel about' },
    h('p', {}, ...rich(t('**Made from one board:** {board} with BIOS {bios}. Other boards and BIOS versions can look different.', { board: `${fw.board} (${fw.boardCode})`, bios: fw.id }))),
    h('p', {}, ...rich(t('**Be careful:** wrong settings can stop a PC from starting. Only change what you understand, and take a photo of the old value first. This page is not from {vendor}.', { vendor: fw.vendor }))),
    h('details', {}, h('summary', {}, t('If the PC does not start any more')),
      h('p', {}, t('Clearing the CMOS puts all BIOS settings back to the factory values:')),
      h('ol', {},
        h('li', {}, t('Wait a few minutes first. After a memory change the PC may restart several times on its own.')),
        h('li', {}, t('Switch the PC off and pull the power cable.')),
        h('li', {}, t('Connect the two pins for "Clear CMOS" for some seconds. The manual shows where they are.'), manualButton('../manuals/', fw.manual?.['clear-cmos'] ?? [])),
        h('li', {}, t('Without such pins: take out the round battery on the board for a few minutes, then put it back.')),
        h('li', {}, t('Plug the power in and start. Set the settings you need again, for example the disk mode.'))),
      manualButton('../manuals/', fw.manual?.trouble ?? [], t('More help')),
      h('p', {}, t('Do you use BitLocker? Have the recovery key ready, Windows may ask for it.'))));
}

/** @param {Firmware} fw @param {boolean} resume go on at the step from before */
function show(fw, resume) {
  running?.abort(); // removes the key listener of the page before
  running = new AbortController();
  const view = { fw, app, signal: running.signal };
  const asked = readGoal(location.hash);
  if (asked) {
    const { goal, input } = asked;
    const missing = goal ? onBoard(fw, goal).missing.map((i) => i.name) : [];
    if (goal && !missing.length) {
      history.replaceState(history.state, '', goalLink(goal));
      showGuide(view, { link: goalLink(goal), names: [goal.name()], build: (byMenu) => buildGoal(fw, goal, byMenu) }, resume);
    } else showBrowse(view, [], [goal ? { kind: 'goal-missing', input: goal.name(), missing, suggestions: [] } : { kind: 'unknown-goal', input, suggestions: [] }]);
    return;
  }
  const { choices, problems } = readLink(fw, location.hash);
  if (choices.length && !problems.length) {
    history.replaceState(history.state, '', writeLink(choices)); // an older long link becomes the short one
    showGuide(view, { link: writeLink(choices), names: choices.map((c) => c.setting.name + (c.value === null ? '' : `: ${c.value}`)), build: (byMenu) => buildGuide(fw, choices, byMenu) }, resume);
  } else showBrowse(view, choices, problems);
}

/** True after a reload or a step back to this page, false when a link was opened. Browsers that cannot tell count as a reload. */
function cameBack() {
  const [entry] = /** @type {PerformanceNavigationTiming[]} */ (performance.getEntriesByType('navigation'));
  return entry?.type !== 'navigate';
}

try {
  const [data, manual] = await Promise.all([getJson('data.json'), getJson('manual.json').catch(() => undefined)]); // a guide also works without a manual
  const fw = { .../** @type {Firmware} */ (data), .../** @type {Pick<Firmware, 'manual'>} */ (manual ? { manual } : {}) };
  byId('board').textContent = `${fw.board} (${fw.boardCode}), BIOS ${fw.id}`;
  app.after(about(fw));
  addEventListener('hashchange', () => {
    show(fw, false);
    scrollTo(0, 0);
  });
  show(fw, cameBack());
} catch (error) {
  app.replaceChildren(h('p', { class: 'panel error' }, `${t('The guide could not be loaded. Reload the page to try again.')} (${String(error)})`));
}
