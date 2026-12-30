import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';

const ROOT = new URL('../', import.meta.url);
/** @param {string} path */
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const boards = /** @type {{ id: string }[]} */ (JSON.parse(read('firmwares.json')));
const pages = ['index.html', 'manuals/index.html', ...boards.map((b) => `${b.id}/index.html`)];
const SITE = 'https://bluscream.github.io/bios/';

/** All modules a module loads, itself included. @param {string} file a path below src/ @param {Set<string>} [seen] */
function graph(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of read(`src/${file}`).matchAll(/^import [^'\n]*'\.\/([\w-]+\.js)'/gm)) graph(m[1] ?? '', seen);
  return seen;
}

test('every page preloads exactly the modules it runs, and only files that exist', () => {
  for (const page of pages) {
    const html = read(page);
    const entry = /<script type="module" src="(?:\.\.\/)?src\/([\w-]+\.js)">/.exec(html)?.[1];
    assert.ok(entry, page);
    const preloaded = [...html.matchAll(/<link rel="modulepreload" href="(?:\.\.\/)?src\/([\w-]+\.js)">/g)].map((m) => m[1]).sort();
    assert.deepEqual(preloaded, [...graph(entry)].filter((f) => f !== entry).sort(), page);
    for (const [, file] of html.matchAll(/<link rel="preload" href="([^"]+)" as="fetch" crossorigin>/g)) assert.ok(existsSync(new URL(file ?? '', new URL(page, ROOT))), `${page}: ${file}`);
  }
});

test('every page tells a browser that cannot run it so', () => {
  for (const page of pages) {
    const html = read(page);
    assert.match(html, /<script src="(?:\.\.\/)?src\/old-browser\.js"><\/script>\s*<script type="module"/, page);
    assert.match(html, /data-loading/, page);
  }
  assert.doesNotMatch(read('src/old-browser.js'), /=>|\b(const|let|import|export|await)\b|`/, 'old-browser.js must stay in old syntax');
});

test('every page has a title, a description and a preview for links to it', () => {
  for (const page of pages) {
    const html = read(page);
    /** @param {RegExp} pattern */
    const one = (pattern) => pattern.exec(html)?.[1] ?? '';
    const address = SITE + page.replace('index.html', '');
    assert.ok(one(/<title>([^<]+)<\/title>/).length > 5, page);
    const description = one(/<meta name="description" content="([^"]+)">/);
    assert.ok(description.length > 40 && description.length < 170, `${page}: description`);
    assert.equal(one(/<meta property="og:description" content="([^"]+)">/), description, page);
    assert.equal(one(/<link rel="canonical" href="([^"]+)">/), address, page);
    assert.equal(one(/<meta property="og:url" content="([^"]+)">/), address, page);
    const image = one(/<meta property="og:image" content="([^"]+)">/);
    assert.ok(image.startsWith(SITE), page);
    const file = new URL(image.slice(SITE.length), ROOT);
    assert.ok(existsSync(file) && statSync(file).size < 200_000, `${page}: ${image}`);
    assert.doesNotMatch(html, /<script[^>]+src="https?:|<link[^>]+href="https?:\/\/(?!bluscream\.github\.io\/bios\/)/, `${page}: nothing is loaded from another site`);
  }
});
