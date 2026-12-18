import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/db.js';
import { upsertCards, upsertQuotes } from '../src/store.js';
import { buildIndex } from '../src/catalogIndex.js';
import { conditionsFromSkus, mergeCond, refreshTcgtracking, sealedFrom } from '../src/providers/tcgtracking.js';

const sample = JSON.parse(readFileSync(new URL('./fixtures/tcgtracking-skus.json', import.meta.url), 'utf8'));
const card = (pid) => ({ id: `tcg:${pid}`, game: 'pokemon', name: `C${pid}`, setName: 'S', number: '1', printedTotal: '9', rarity: 'Rare', ext: { groupId: 23651, baseName: 'C' } });

test('reads real market prices per condition and skips rows without one', () => {
  const m = conditionsFromSkus(sample);
  assert.deepEqual(m.get('589855|normal'), { LP: 0.13 });
  assert.deepEqual(m.get('589855|reverseHolofoil'), { LP: 0.23 });
  assert.equal(m.has('565600|normal'), false, 'no mkt, no entry');
  for (const c of m.values()) assert.ok(!('NM' in c), 'Near Mint stays with TCGCSV');
});

test('this source wins; PokemonPriceTracker fills only conditions it lacks', () => {
  assert.deepEqual(mergeCond({ LP: 5 }, { LP: 9, MP: 4 }), { LP: 5, MP: 4 });
  assert.equal(mergeCond(undefined, undefined), null);
});

test('sealed products need a real market price', () => {
  const out = sealedFrom({ products: [{ id: 1, name: 'Box' }, { id: 2, name: 'Pack' }] }, { prices: { 1: { tcg: { Normal: { low: 100, market: 120 } } }, 2: { tcg: [] } } });
  assert.deepEqual(out, [{ id: 1, name: 'Box', market: 120, low: 100, image: null }]);
});

function setup() {
  const db = openDatabase(':memory:');
  db.run(`INSERT INTO sets (id, name, code, series, released, cards) VALUES ('23651', 'S', 'SSP', 'x', '2024-11-08', 2)`);
  upsertCards(db, [card(589855), card(111)]);
  db.run(`INSERT INTO valuations (card_id, variant, raw) VALUES ('tcg:589855', 'normal', 0.12)`);
  return db;
}
const reply = (calls) => async (url, init) => {
  calls.push([url, init.headers['If-None-Match']]);
  if (url.endsWith('/sets')) return new Response(JSON.stringify({ sets: [{ id: 23651, sku_count: 5 }, { id: 999, sku_count: 5 }] }), { status: 200 });
  return calls.filter((c) => c[0] === url).length > 1 ? new Response(null, { status: 304 }) : new Response(JSON.stringify(sample), { status: 200, headers: { etag: '"abc"' } });
};

test('refresh stores conditions, merges with PPT in the index, and uses ETag next time', async () => {
  const db = setup();
  upsertQuotes(db, [{ cardId: 'tcg:589855', variant: 'normal', source: 'ppt', data: { cond: { LP: 1, HP: 0.05 }, found: false } }]);
  const calls = [];
  const n = await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply(calls), pause: 0 });
  assert.ok(n >= 1);
  assert.equal(calls.filter((c) => c[0].includes('/skus')).length, 1, 'one request per known set');
  assert.deepEqual(buildIndex(db).cards.find((c) => c[0] === 589855)[6][0][5], { LP: 0.13, HP: 0.05 });
  await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply(calls), pause: 0 });
  assert.equal(calls.at(-1)[1], '"abc"', 'sends If-None-Match');
});

test('an API outage never throws', async () => {
  const db = setup();
  assert.equal(await refreshTcgtracking(db, {}, () => {}, { fetchImpl: async () => { throw new Error('down'); }, pause: 0 }), 0);
});

test('overlong variant names are skipped', () => {
  const long = 'x'.repeat(41);
  const m = conditionsFromSkus({ products: { 7: { a: { cnd: 'LP', var: long, mkt: 1 }, b: { cnd: 'LP', var: 'Normal', mkt: 2 } } } });
  assert.equal(m.size, 1);
  assert.deepEqual(m.get('7|normal'), { LP: 2 });
});

test('only a short string ETag is stored', async () => {
  for (const [etag, stored] of [['"abc"', true], ['e'.repeat(201), false]]) {
    const db = setup();
    const f = async (url) => url.endsWith('/sets')
      ? new Response(JSON.stringify({ sets: [{ id: 23651, sku_count: 5 }] }), { status: 200 })
      : new Response(JSON.stringify(sample), { status: 200, headers: { etag } });
    await refreshTcgtracking(db, {}, () => {}, { fetchImpl: f, pause: 0 });
    const row = db.get(`SELECT value FROM settings WHERE key LIKE '_tcgtrackingEtag:%'`);
    assert.equal(Boolean(row), stored);
  }
});
