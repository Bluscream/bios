/** The guide itself: one step per screen. */
import { copy, h, rich } from './dom.js';
import { closeUp, manualForStep } from './guide.js';
import { t } from './i18n.js';
import { manualButton } from './manual-view.js';

/**
 * @typedef {import('./guide.js').Step} Step
 * @typedef {import('./guide.js').Drawing} Drawing
 * @typedef {import('./browse-view.js').View} View
 */

const PHONE = matchMedia('(max-width: 700px)');
const ARROW = 'M2 14h34V3l22 19-22 19V30H2z';

/** The step survives a reload, which phones do on their own when the page was in the background. A link that is opened starts at the first step. */
const memory = {
  /** @param {string} key */
  read(key) {
    try {
      return Number(sessionStorage.getItem(key)) || 0;
    } catch {
      return 0; // storage is blocked: start at the first step
    }
  },
  /** @param {string} key @param {number} step */
  write(key, step) {
    try {
      sessionStorage.setItem(key, String(step));
    } catch {
      // Storage is blocked. Only the step after a reload is lost.
    }
  },
};

/** A list in the style of the BIOS, for steps without a picture. @param {Drawing} drawing @param {() => void} next */
function drawn(drawing, next) {
  return h('figure', { class: 'drawn' },
    h('figcaption', {}, t('No picture of this screen. This is a drawing, not a photo:')),
    h('div', { class: `fake${drawing.popup ? ' popup' : ''}` }, h('div', { class: 'fake-title' }, drawing.title),
      ...drawing.rows.map((row, i) => (i === drawing.target
        ? h('button', { class: 'fake-row target', type: 'button', onclick: next }, h('span', { class: 'fake-arrow', 'aria-hidden': 'true' }, '➜'), row.name)
        : h('div', { class: 'fake-row' }, row.name)))));
}

/** @typedef {{ link: string, names: string[], build: (byMenu: boolean) => Step[] }} Shown what the page shows: the guide for some settings, or for a goal */

/** @param {View} view @param {Shown} shown @param {boolean} resume go on at the step from before a reload; a guide that was just chosen starts at its first step, where the warnings are */
export function showGuide({ fw, app, signal }, { link, names, build }, resume) {
  const key = `bios-guide:${fw.id}:${link}`;
  document.title = `${names.join(', ')} · ${t('BIOS guide')}`;
  if (!resume) for (const k of [key, `${key}:menu`]) memory.write(k, 0);
  let byMenu = memory.read(`${key}:menu`) === 1;
  let steps = build(byMenu);
  let at = Math.min(memory.read(key), steps.length - 1);
  let whole = !PHONE.matches;

  const stage = h('div', { class: 'stage' });
  const back = h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => go(at - 1) }, t('Back'));
  const next = h('button', { class: 'btn', type: 'button', onclick: () => go(at + 1) }, t('Next'));
  const count = h('span', { class: 'count' });
  const bar = h('progress', { max: steps.length, 'aria-label': t('Progress') });
  const copyButton = h('button', { class: 'btn btn-ghost small', type: 'button', onclick: () => void copy(copyButton, new URL(link, location.href).href) }, t('Copy link'));

  /** @param {number} to */
  function go(to) {
    if (to < 0 || to >= steps.length || to === at) return;
    at = to;
    memory.write(key, at);
    draw();
    stage.querySelector('h1')?.focus({ preventScroll: true });
    if (app.getBoundingClientRect().top < 0) app.scrollIntoView();
  }

  /** Shows the other way to change a setting, from the first step that is different. @param {'menu' | 'button'} way */
  function change(way) {
    const before = steps;
    byMenu = way === 'menu';
    memory.write(`${key}:menu`, Number(byMenu));
    steps = build(byMenu);
    bar.max = steps.length;
    at = -1;
    go(steps.findIndex((s, i) => s.text !== before[i]?.text));
  }

  /** @param {Step} step */
  function picture(step) {
    const image = step.image ? fw.images[step.image] : undefined;
    if (!image || !step.box) return null;
    const [x, y, w, height] = step.box;
    const close = closeUp(step.box, image, step.row);
    const part = whole ? { x: 0, y: 0, w: image.w, h: image.h } : close;
    /** @param {number} px */ const px = (px) => `${(px / image.w) * 100}%`;
    /** @param {number} py */ const py = (py) => `${(py / image.h) * 100}%`;
    const arrowX = close.arrow === 'left' ? x - 66 : x + w + 6;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 60 44');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', `arrow from-${close.arrow}`);
    svg.setAttribute('style', `left:${px(arrowX)};top:${py(y + height / 2 - 22)};width:${px(60)};height:${py(44)}`);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', ARROW);
    svg.append(path);
    const inner = h('div', { class: 'inner', style: `width:${(image.w / part.w) * 100}%;height:${(image.h / part.h) * 100}%;left:${(-part.x / part.w) * 100}%;top:${(-part.y / part.h) * 100}%` },
      h('img', { src: image.src, width: image.w, height: image.h, alt: t('BIOS screen. The marked spot is {name}.', { name: step.target ?? '' }) }),
      h('button', { class: 'spot', type: 'button', 'aria-label': t('{name}: go to the next step', { name: step.target ?? t('Marked spot') }), style: `left:${px(x)};top:${py(y)};width:${px(w)};height:${py(height)}`, onclick: () => go(at + 1) }),
      svg);
    return h('figure', { class: 'shot' }, h('div', { class: 'frame', style: `aspect-ratio:${part.w}/${part.h}` }, inner),
      h('figcaption', {}, h('span', { class: 'hint' }, t('Picture from one PC. Its values are examples, not advice.')),
        h('button', { class: 'btn btn-ghost small', type: 'button', onclick: () => { whole = !whole; draw(); } }, whole ? t('Zoom in') : t('Whole screen'))));
  }

  /** @param {Step} step @returns {(Node | null)[]} */
  function body(step) {
    if (step.kind === 'warn') return [h('ul', { class: 'warning' }, ...step.notes.map((n) => h('li', {}, ...rich(n))))];
    if (step.kind === 'goal' || step.kind === 'look') return step.notes.map((n) => h('p', {}, ...rich(n)));
    if (step.kind === 'bootpick' && !step.image) return []; // its notes say all
    if (step.kind === 'bootmenu') return step.keys.map((k) => h('div', { class: 'big-key', 'aria-hidden': 'true' }, h('kbd', {}, k)));
    if (step.kind === 'enter') return [h('div', { class: 'big-key', 'aria-hidden': 'true' }, h('kbd', {}, fw.enterKey === 'Delete' ? t('Del') : fw.enterKey))];
    if (step.kind === 'done') return [...step.notes.map((n) => h('p', {}, ...rich(n))), h('p', {}, h('a', { class: 'btn btn-ghost', href: '#' }, t('Change another setting')))];
    return [picture(step) ?? (step.drawing ? drawn(step.drawing, () => go(at + 1)) : h('p', { class: 'panel notice' }, t('We have no picture of this question.')))];
  }

  function draw() {
    const step = steps[at];
    if (!step) return;
    const warning = step.kind === 'warn';
    const ownNotes = warning || ['goal', 'look', 'done'].includes(step.kind); // body() shows their notes in its own way
    stage.className = `stage ${step.kind}`;
    stage.replaceChildren(
      h('h1', { tabindex: '-1' }, ...rich(step.text)),
      step.keys.length > 0 && step.kind !== 'enter' && step.kind !== 'bootmenu' ? h('p', { class: 'keys' }, h('span', { class: 'hint' }, `${t('Keys')}: `), ...step.keys.flatMap((k) => [h('kbd', {}, k), ' '])) : '',
      ...body(step).filter((n) => n !== null),
      step.link ? h('p', {}, h('a', { class: 'btn btn-ghost small', href: step.link.href }, step.link.text)) : '',
      step.otherWay ? h('p', {}, h('button', { class: 'btn btn-ghost small other-way', type: 'button', onclick: () => { if (step.otherWay) change(step.otherWay); } }, step.otherWay === 'menu' ? t('Other way: through the menu') : t('Other way: with the big button'))) : '',
      ...(ownNotes ? [] : step.notes.map((n) => h('p', { class: 'note' }, ...rich(n)))),
      manualButton('../manuals/', manualForStep(fw, step), step.kind === 'done' ? t('If the PC does not start') : t('Manual')) ?? '',
    );
    back.disabled = at === 0;
    next.hidden = at === steps.length - 1;
    next.textContent = warning ? t('I understand, start') : t('Next');
    count.textContent = t('Step {n} of {total}', { n: at + 1, total: steps.length });
    bar.value = at + 1;
    const coming = steps[at + 1]?.image;
    const image = coming ? fw.images[coming] : undefined;
    if (image) new Image().src = image.src;
  }

  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || (event.target instanceof Element && event.target.closest('input, select, textarea'))) return; // these use the arrow keys themselves
    if (event.key === 'ArrowRight') go(at + 1);
    else if (event.key === 'ArrowLeft') go(at - 1);
    else return;
    event.preventDefault();
  }, { signal });
  PHONE.addEventListener('change', () => { whole = !PHONE.matches; draw(); }, { signal });

  app.replaceChildren(
    h('div', { class: 'guide-head' }, h('ul', { class: 'chips', 'aria-label': t('This guide changes') }, ...names.map((n) => h('li', { class: 'chip static' }, n))),
      h('div', { class: 'tray-actions' }, copyButton, h('a', { class: 'btn btn-ghost small', href: '#' }, t('All settings')))),
    h('section', { class: 'panel guide', 'aria-label': t('Guide') }, stage),
    h('nav', { class: 'steps', 'aria-label': t('Steps') }, back, h('div', { class: 'progress' }, count, bar), next),
  );
  draw();
}
