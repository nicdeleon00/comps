import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreReliability, vanishingStores, RULES } from '../src/stock/reliability.js';
import { findRestocks } from '../src/stock/index.js';

const H = 3600_000;
const D = 24 * H;
const now = Date.UTC(2026, 11, 15, 12);
const t = (daysAgo, hours = 0) => now - daysAgo * D - hours * H;

/** A stock.json with one in-stock entry per series key; Dollar General reports exact counts, Best Buy doesn't. */
function docWith(entries) {
  return {
    updatedAt: now,
    chains: { dg: { ok: true, exact: true, checkedAt: now }, bestbuy: { ok: true, exact: false, checkedAt: now } },
    stores: [], products: [],
    stock: entries.map(([s, p, extra = {}]) => ({ s, p, in: true, low: false, qty: 1, since: t(30), ...extra })),
  };
}

test('a healthy store: counts move and sell down, nothing flagged', () => {
  const history = { series: {
    'dg:1|etb': [[t(6), 4], [t(5), 3], [t(4), 1], [t(3), 0], [t(1), 6], [t(0, 5), 4]],
  } };
  const doc = docWith([['dg:1', 'etb']]);
  assert.equal(scoreReliability(doc, history), 0);
  assert.deepEqual(doc.stock[0].rel, { ok: true, score: 1, why: null });
});

test('stuck: the same count for days that never sold down', () => {
  const history = { series: { 'dg:2|tin': [[t(14), 0], [t(10), 2], [t(8), 3]] } };
  const doc = docWith([['dg:2', 'tin']]);
  scoreReliability(doc, history);
  assert.equal(doc.stock[0].rel.ok, false);
  assert.equal(doc.stock[0].rel.why, 'Same count (3) for 8 days, never sold down');
  // If stock.json says it came back in stock lately, the count can't have sat still before that.
  const back = docWith([['dg:2', 'tin', { since: t(2) }]]);
  scoreReliability(back, history);
  assert.equal(back.stock[0].rel.ok, true);
  // Four quiet days is normal for a slow store.
  const calm = docWith([['dg:2', 'tin']]);
  scoreReliability(calm, { series: { 'dg:2|tin': [[t(10), 2], [t(4), 3]] } });
  assert.equal(calm.stock[0].rel.ok, true);
  // Not for chains that don't report counts (Best Buy says only in or out).
  const bb = docWith([['bestbuy:2', 'tin']]);
  scoreReliability(bb, { series: { 'bestbuy:2|tin': [[t(5), 1]] } });
  assert.equal(bb.stock[0].rel.ok, true);
});

test('one: a single unit that never changes for a week', () => {
  // It sold down to 1 (so not "stuck"), then sat there for 8 days.
  const history = { series: { 'dg:3|box': [[t(12), 5], [t(8), 1]] } }; // sold down, so not "stuck"
  const doc = docWith([['dg:3', 'box']]);
  scoreReliability(doc, history);
  assert.equal(doc.stock[0].rel.why, 'Shows 1 on hand for 8 days');
});

test('flapping: back in stock again and again within a few days', () => {
  const pts = [];
  for (let i = 0; i < 4; i++) pts.push([t(2, 12 - i * 3), 2], [t(2, 11 - i * 3), 0]);
  pts.push([t(0, 1), 2]);
  const doc = docWith([['dg:4', 'pack']]);
  scoreReliability(doc, { series: { 'dg:4|pack': pts } });
  assert.equal(doc.stock[0].rel.ok, false);
  assert.match(doc.stock[0].rel.why, /^In and out of stock 5 times in 3 days$/);
});

test('vanishing: a store whose new items are mostly gone by the next check', () => {
  const quick = (k) => [[t(k), 0], [t(k - 0.5), 3], [t(k - 0.5) + 15 * 60_000, 0]];
  const history = { series: {
    'dg:5|a': quick(9), 'dg:5|b': quick(7), 'dg:5|c': quick(5),
    'dg:5|d': [[t(3), 0], [t(0, 2), 4]], // in stock now, at the same store
    'dg:6|a': [[t(9), 0], [t(8), 3], [t(6), 1], [t(5), 0]], // a normal store: sold over days
  } };
  assert.deepEqual([...vanishingStores(history).keys()], ['dg:5']);
  const doc = docWith([['dg:5', 'd']]);
  scoreReliability(doc, history);
  assert.equal(doc.stock[0].rel.why, 'At this store, 3 of 3 items that showed up were gone by the next check');
});

test('Best Buy "low stock" that lasts over a week', () => {
  const doc = docWith([['bestbuy:7', 'upc', { low: true, since: t(9), qty: null }], ['bestbuy:8', 'upc', { low: true, since: t(2), qty: null }]]);
  scoreReliability(doc, { series: {} });
  assert.equal(doc.stock[0].rel.why, '"Low stock" for 9 days');
  assert.equal(doc.stock[1].rel.ok, true);
});

test('two patterns at once score lower; sold-out entries get no flag', () => {
  const history = { series: { 'dg:9|tin': [[t(9), 1]] } }; // stuck and one
  const doc = docWith([['dg:9', 'tin']]);
  doc.stock.push({ s: 'dg:9', p: 'old', in: false, low: false, qty: null, since: t(1), rel: { ok: false } });
  scoreReliability(doc, history);
  assert.equal(doc.stock[0].rel.score, 0.1);
  assert.equal(doc.stock[1].rel, undefined);
  assert.ok(RULES.stuckDays <= RULES.oneDays);
});

test('no restock alert for an unreliable result', () => {
  const store = { id: 'dg:1', chain: 'dg', name: 'Main St', distance: 2 };
  const product = { id: 'etb', chain: 'dg', name: 'Elite Trainer Box' };
  const previous = { stores: [store], chains: { dg: { checkedAt: now - 15 * 60_000 } } };
  const doc = { updatedAt: now, chains: { dg: { ok: true } }, stores: [store], products: [product],
    stock: [{ s: 'dg:1', p: 'etb', in: true, qty: 2, since: now, rel: { ok: true, score: 1, why: null } }] };
  assert.equal(findRestocks(previous, doc).length, 1);
  doc.stock[0].rel = { ok: false, score: 0.55, why: 'In and out of stock 4 times in 3 days' };
  assert.equal(findRestocks(previous, doc).length, 0);
});
