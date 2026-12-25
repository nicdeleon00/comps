import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openDatabase } from '../src/db.js';
import { rebuildValuations } from '../src/engine/valuation.js';
import { buildIndex } from '../src/catalogIndex.js';
import { conditionsFromSkus, mergeCond, refreshTcgtracking, sealedFrom, variantFromSku } from '../src/providers/tcgtracking.js';
import { mapPricing } from '../src/providers/catalog.js';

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

test('a new /pricing answer updates sealed prices even when the product list is unchanged', async () => {
  const db = openDatabase(':memory:');
  await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply([]), pause: 0 });
  const id = db.get('SELECT id FROM sealed').id;
  db.run('UPDATE sealed SET market = 1 WHERE id = ?', id);
  await refreshTcgtracking(db, {}, () => {}, { fetchImpl: reply([]), pause: 0 });
  assert.equal(db.get('SELECT market FROM sealed WHERE id = ?', id).market, set.pricing.prices[id].tcg && Object.values(set.pricing.prices[id].tcg).find((x) => x.market > 0).market);
});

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

test('changes are like for like across the source switch', async () => {
  const { priceSwitchDay } = await import('../src/engine/valuation.js');
  const db = openDatabase(':memory:');
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  db.run(`INSERT INTO cards (id, game, name, set_name, number) VALUES ('tcg:1','pokemon','A','S','1')`);
  db.run(`INSERT INTO quotes (card_id, variant, source, currency, data, updated_at) VALUES ('tcg:1','normal','tcgplayer','USD','{"market":11}',0)`);
  // Old-source history: $10 ten days ago. Source switched 2 days ago: first new point $10.50.
  db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:1','normal',?,10)`, day(10));
  db.run(`INSERT INTO settings(key, value) VALUES ('priceSwitchDay', ?)`, day(2));
  db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:1','normal',?,10.5)`, day(2));
  assert.equal(priceSwitchDay(db), day(2), 'the switch day is kept once set');
  rebuildValuations(db, 1.1);
  const v = db.get(`SELECT raw, change_7d, change_7d_since, change_30d_since FROM valuations`);
  assert.equal(v.raw, 11);
  assert.equal(Math.round(v.change_7d * 1000) / 1000, 0.048, 'measured from the first new-source price (10.50), not the old 10.00');
  assert.equal(v.change_7d_since, day(2));
  assert.equal(v.change_30d_since, day(2));
  assert.equal(db.get(`SELECT COUNT(*) n FROM history WHERE day = ?`, day(10)).n, 1, 'old history is kept');
});

test("a printing's key follows the API's stable id, not its name", () => {
  const ids = new Map();
  const names = new Map();
  assert.equal(variantFromSku({ vid: 3, var: 'Holofoil' }, ids, names), 'holofoil');
  // Renamed on their side, same id: the key a card's history is already under is kept.
  assert.equal(variantFromSku({ vid: 3, var: 'Holo Foil' }, ids, names), 'holofoil');
  // ...and /pricing, which has no ids, follows the names learned from /skus.
  const [q] = mapPricing({ prices: { 42: { tcg: { 'Holo Foil': { market: 9 } } } } }, new Set(['tcg:42']), names);
  assert.equal(q.variant, 'holofoil');
});

test('a row with no name falls back to the compact one, and a nameless, idless row is skipped', () => {
  assert.equal(variantFromSku({ vid: 4, var_a: 'RH' }, new Map(), new Map()), 'rh');
  assert.equal(variantFromSku({ cnd: 'LP' }, new Map(), new Map()), null);
});

test('no price is too high to keep (a sealed vintage box really does cost six figures)', () => {
  const m = conditionsFromSkus({ products: { 7: { a: { cnd: 'LP', var: 'Normal', mkt: 450_000 } } } });
  assert.deepEqual(m.get('7|normal'), { LP: 450_000 });
  const [q] = mapPricing({ prices: { 7: { tcg: { Normal: { market: 450_000, low: 400_000 } } } } }, new Set(['tcg:7']));
  assert.equal(q.data.market, 450_000);
});
