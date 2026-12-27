import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Every page the router answers needs a file of its own.
 *
 * GitHub Pages picks a file before our code runs. A route with no file falls back to 404.html,
 * which does load the app and show the right page — but it answers HTTP 404, and anything that
 * reads the link rather than opening it (iMessage, Discord, a search engine) sees a dead page and
 * the site's generic wording instead of the page's own.
 *
 * Four pages were added without their entry and sat like that until someone noticed. This is how
 * you find out instead: add a route, add a line to PAGES in scripts/prerender.mjs.
 */
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** The `if (path === '/x')` lines in the router, which are the pages with a fixed address. */
function routedPaths(): string[] {
  const src = read('../src/main.tsx');
  const body = src.slice(src.indexOf('function route('));
  return [...new Set([...body.matchAll(/path === '(\/[a-z-]*)'/g)].map((m) => m[1]))];
}

/** The first column of PAGES in the prerender script. */
function prerenderedPaths(): string[] {
  const src = read('../../scripts/prerender.mjs');
  const list = src.slice(src.indexOf('const PAGES = ['), src.indexOf('const SITE'));
  return [...list.matchAll(/\[\s*'(\/[a-z-]*)'/g)].map((m) => m[1]);
}

test('every routed page is prerendered', () => {
  const routed = routedPaths();
  assert.ok(routed.length > 10, `expected to find the routes, found ${routed.length}`);
  const pages = new Set(prerenderedPaths());
  const missing = routed.filter((p) => !pages.has(p));
  assert.deepEqual(missing, [], `add these to PAGES in scripts/prerender.mjs: ${missing.join(', ')}`);
});

test('nothing is prerendered that the router does not answer', () => {
  const routed = new Set(routedPaths());
  const stale = prerenderedPaths().filter((p) => !routed.has(p));
  assert.deepEqual(stale, [], `these have a page but no route: ${stale.join(', ')}`);
});
