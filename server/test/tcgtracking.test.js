import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/db.js';
import { rebuildValuations } from '../src/engine/valuation.js';
import { buildIndex } from '../src/catalogIndex.js';
import { conditionsFromSkus, mergeCond, refreshTcgtracking, sealedFrom } from '../src/providers/tcgtracking.js';

const sample = JSON.parse(readFileSync(new URL('./fixtures/tcgtracking-skus.json', import.meta.url), 'utf8'));
const card = (pid) => ({ id: `tcg:${pid}`, game: 'pokemon', name: `C${pid}`, setName: 'S', number: '1', printedTotal: '9', rarity: 'Rare', ext: { groupId: 23651, baseName: 'C' } });

test('reads real market prices per condition and skips rows without one', () => {
  const m = conditionsFromSkus(sample);
  assert.deepEqual(m.get('589855|normal'), { LP: 0.13 });
  assert.deepEqual(m.get('589855|reverseHolofoil'), { LP: 0.23 });
  assert.equal(m.has('565600|normal'), false, 'no mkt, no entry');
  for (const c of m.values()) assert.ok(!('NM' in c), 'Near Mint comes from /pricing');
});

test('only real condition prices are kept', () => {
  assert.deepEqual(mergeCond({ LP: 5, MP: 0, HP: NaN }), { LP: 5 });
  assert.equal(mergeCond(undefined), null);
});

test('sealed products need a real market price', () => {
  const out = sealedFrom({ products: [{ id: 1, name: 'Box' }, { id: 2, name: 'Pack' }] }, { prices: { 1: { tcg: { Normal: { low: 100, market: 120 } } }, 2: { tcg: [] } } });
  assert.deepEqual(out, [{ id: 1, name: 'Box', market: 120, low: 100, image: null }]);
});

const set = JSON.parse(readFileSync(new URL('./fixtures/tcgtracking-set.json', import.meta.url), 'utf8'));
const reply = (calls, etag = '"abc"') => async (url, init) => {
  calls.push([url, init.headers['If-None-Match']]);
  const kind = url.split('/').pop();
  if (calls.filter((c) => c[0] === url).length > 1 && kind !== 'sets') return new Response(null, { status: 304 });
  return new Response(JSON.stringify(set[kind]), { status: 200, headers: kind === 'sets' ? {} : { etag } });
};

test('refresh fills catalog, prices, conditions and sealed; uses ETag next time', async () => {
  const db = openDatabase(':memory:');
  const calls = [];
  const n = await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply(calls), pause: 0 });
  assert.equal(n, db.get(`SELECT COUNT(*) n FROM quotes WHERE source = 'tcgplayer'`).n);
  assert.ok(n >= 6);
  assert.equal(db.get(`SELECT cards FROM sets WHERE id = '23651'`).cards, 6);
  assert.equal(db.get(`SELECT id FROM cards WHERE id = 'tcg:589939'`).id, 'tcg:589939', 'same TCGplayer product ids');
  for (const e of ['cards', 'pricing', 'skus', 'sealed']) assert.equal(calls.filter((c) => c[0].endsWith('/' + e)).length, 1, `one ${e} request per set`);
  // Sealed: priced products only, no code cards, image from the TCGplayer picture host.
  const sealed = db.all('SELECT name, type, market, image FROM sealed');
  assert.ok(sealed.length >= 1 && sealed.every((r) => r.market > 0 && !/code card/i.test(r.name)));
  assert.ok(sealed.every((r) => r.image === null || r.image.startsWith('https://tcgplayer-cdn.tcgplayer.com/product/')));
  rebuildValuations(db, 1.1);
  const row = buildIndex(db).cards.find((c) => c[0] === 589939);
  assert.ok(row[6][0][1] > 0, 'raw price reaches the index');
  assert.equal(row[6][0][2], null, 'no graded price');
  assert.ok(buildIndex(db).cards.some((c) => c[6].some((v) => v[5])), 'conditions reach the index');
  await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply(calls), pause: 0 });
  assert.equal(calls.at(-1)[1], '"abc"', 'sends If-None-Match');
});

test('an API outage never throws', async () => {
  const db = openDatabase(':memory:');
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
    const db = openDatabase(':memory:');
    await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply([], etag), pause: 0 });
    const row = db.get(`SELECT value FROM settings WHERE key LIKE '_tcgtrackingEtag:%'`);
    assert.equal(Boolean(row), stored);
  }
});
