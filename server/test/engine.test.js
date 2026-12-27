import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeEV, ERA_RATES, eraOf } from '../src/engine/grading.js';
import { classifyListing, parseGrade } from '../src/engine/listings.js';
import { valuate, holdingValue, gradeKey, conditionPrice } from '../src/engine/valuation.js';
import { openDatabase } from '../src/db.js';
import { scoreSignal, computeSignals } from '../src/engine/signals.js';
import { mapProduct, mapPricing, prepareSets, cleanSetName, seriesFor, variantKey, isJumboSet } from '../src/providers/catalog.js';
import { parseCSV, similarity, money } from '../src/lib/util.js';
import { byPrinting } from '../src/export.js';

const costs = { fee: 25, shipping: 5, sellFeePct: 0.13, sellFixed: 0 };

test('grade EV: hand-checked example', () => {
  const g = gradeEV({ raw: 20, g8: 15, g9: 40, psa10: 200 }, costs, { p10: 0.5, p9: 0.4, p8: 0.1 });
  // net10 = 174, net9 = 34.8, net8 = 13.05; EV = 87 + 13.92 + 1.305 = 102.225
  assert.equal(g.cost, 50);
  assert.equal(g.ev, 102.23);
  assert.ok(Math.abs(g.profit - 52.225) < 0.01);
  assert.equal(g.multiple, 10);
  // break-even: non-10 net = (0.4*34.8 + 0.1*13.05)/0.5 = 30.45; (50-30.45)/(174-30.45)
  assert.ok(Math.abs(g.breakEven - (50 - 30.45) / (174 - 30.45)) < 0.001);
});

test('grade EV: unprofitable even at 100% tens has no break-even', () => {
  const g = gradeEV({ raw: 100, g9: 90, psa10: 120 }, costs, ERA_RATES.modern);
  assert.equal(g.breakEven, null);
  assert.ok(g.profit < 0);
});

test('grade EV: needs raw and PSA 10', () => {
  assert.equal(gradeEV({ raw: 10 }, costs, ERA_RATES.modern), null);
  assert.equal(gradeEV({ psa10: 10 }, costs, ERA_RATES.modern), null);
});

test('Pokémon era buckets', () => {
  assert.equal(eraOf('1999-01-09'), 'wotc');
  assert.equal(eraOf('2005-02-14'), 'ex');
  assert.equal(eraOf('2014-05-07'), 'bwxy');
  assert.equal(eraOf('2019-08-23'), 'sm');
  assert.equal(eraOf('2023-09-22'), 'modern');
});

const charizard = { game: 'pokemon', name: 'Charizard', base_name: 'Charizard', number: '004', printed_total: '102', set_name: 'Base Set' };

test('listing filter: accepts a clean raw copy', () => {
  assert.deepEqual(classifyListing('Charizard 4/102 Base Set Holo Rare WOTC 1999 NM', charizard, 'holofoil'), { ok: true });
});

test('listing filter: parses graded slabs', () => {
  const r = classifyListing('PSA 9 MINT Charizard 4/102 Base Set Holo Unlimited', charizard, 'holofoil');
  assert.equal(r.ok, true);
  assert.equal(r.grader, 'PSA');
  assert.equal(r.grade, '9');
  assert.deepEqual(parseGrade('Beckett BGS 9.5 Gem Mint Lugia'), { grader: 'BGS', grade: '9.5' });
  assert.deepEqual(parseGrade('CGC Pristine 10 Pikachu'), { grader: 'CGC', grade: '10' });
});

test('listing filter: rejects junk, wrong printing, damage', () => {
  const cases = [
    ['Charizard 4/102 Base Set PROXY custom card', 'junk'],
    ['Charizard 4/102 Base Set 1st Edition Holo', 'edition'],
    ['Charizard 4/102 Base Set Shadowless Holo', 'shadowless'],
    ['Charizard 14/102 Holo Rare', 'number'],
    ['Charizard 4/102 Base Set Holo heavily played', 'condition'],
    ['Japanese Charizard No. 006 Base Set Holo 4/102', 'language'],
    ['Pokemon lot Charizard 4/102 and more', 'junk'],
    ['Charizard 4/102 Base Set Holo graded slab', 'graded-unknown'],
  ];
  for (const [title, why] of cases) {
    const r = classifyListing(title, charizard, 'holofoil');
    assert.equal(r.ok, false, title);
    assert.ok(r.reason.startsWith(why), `${title}: ${r.reason}`);
  }
});

test('listing filter: "120 HP" is not a condition', () => {
  assert.equal(classifyListing('Charizard 120 HP 4/102 Base Set Holo', charizard, 'holofoil').ok, true);
});

test('valuation: the price is the Open TCG API market price, nothing blended in', () => {
  const v = valuate([
    { source: 'tcgplayer', data: { market: 100, low: 70 } },
    { source: 'cardmarket', data: { trend: 90 } },
    { source: 'pricecharting', data: { ungraded: 400 } },
  ]);
  assert.equal(v.raw, 100);
  assert.equal(v.raw_low, 70);
  assert.equal(v.sources, 1);
  assert.equal(v.psa10, null);
  assert.equal(valuate([{ source: 'cardmarket', data: { trend: 90 } }]).raw, null);
});

test('holding value uses grade, then condition', () => {
  const v = { raw: 100, g9: 300, psa10: 900, bgs10: 1200 };
  assert.equal(holdingValue({ grader: 'PSA', grade: '10' }, v).value, 900);
  assert.equal(holdingValue({ grader: 'BGS', grade: '10' }, v).value, 1200);
  assert.equal(holdingValue({ grader: 'CGC', grade: '9' }, v).value, 300);
  // Played cards: the published price for the condition when there is one.
  assert.equal(holdingValue({ condition: 'LP' }, v).value, 100);
  assert.equal(holdingValue({ condition: 'LP' }, { ...v, cond: { LP: 71.5 } }).value, 71.5);
  assert.equal(holdingValue({ condition: 'LP' }, { ...v, cond: { LP: 71.5 } }).basis, 'LP');
  // No price for the condition asked: take the nearest published one, more worn first. Only LP is
  // priced here, so a Moderately Played copy is worth at most that — never the Near Mint 100.
  assert.equal(holdingValue({ condition: 'MP' }, { ...v, cond: { LP: 71.5 } }).value, 71.5);
  assert.equal(holdingValue({ condition: 'MP' }, { ...v, cond: { LP: 71.5 } }).basis, 'LP');
  assert.equal(gradeKey('SGC', '9.5'), 'g95');
});

test('signal score is monotonic in discount', () => {
  const a = scoreSignal({ discount: 0.2, upside: 50, confidence: 0.8, kind: 'listing' });
  const b = scoreSignal({ discount: 0.4, upside: 50, confidence: 0.8, kind: 'listing' });
  assert.ok(b > a);
});

// Shapes below are copied from live Open TCG API responses.
test('Open TCG API groups: set names and eras', () => {
  assert.equal(cleanSetName('SWSH07: Evolving Skies'), 'Evolving Skies');
  assert.equal(cleanSetName('SV: Scarlet & Violet 151'), 'Scarlet & Violet 151');
  assert.equal(cleanSetName('SM - Cosmic Eclipse'), 'Cosmic Eclipse');
  assert.equal(cleanSetName('ME06: Delta Reign'), 'Delta Reign');
  assert.equal(seriesFor('ME06: Delta Reign', '2026-11-06'), 'Mega Evolution');
  assert.equal(seriesFor('SV: Prismatic Evolutions', '2025-01-17'), 'Scarlet & Violet');
  assert.equal(seriesFor('Hidden Fates: Shiny Vault', '2019-08-23'), 'Sun & Moon');
  assert.equal(seriesFor('EX Team Rocket Returns', '2004-11-01'), 'EX');
  assert.equal(seriesFor('Team Rocket', '2000-04-24'), 'Wizards of the Coast');
  assert.equal(seriesFor('McDonald\'s Promos 2019', '2019-10-01'), 'Sun & Moon');
  // Placeholder dates shared by many groups are ignored.
  const gs = prepareSets(Array.from({ length: 7 }, (_, i) => ({ id: i, name: `POP Series ${i}`, published_on: '2026-11-01' })));
  assert.equal(gs[0].released, null);
  assert.equal(gs[0].series, 'POP');
});

test('Jumbo cards: clean names, where they came from, and numberless ones kept', () => {
  const jumbo = prepareSets([{ id: 1528, name: 'Jumbo Cards', published_on: '2011-01-01' }])[0];
  const one = (name, number) => mapProduct({ id: 9, name, number: number ?? null }, jumbo);
  // The six names from docs/design/jumbo.md.
  const cases = [
    ['Charizard EX - XY17 (XY Black Star Promos)', 'XY17', 'Charizard EX', 'XY Black Star Promos'],
    ['Dragonite EX - 74/111', '74/111', 'Dragonite EX', undefined],
    ['Alakazam - 1/12 (Box Topper)', '1/12', 'Alakazam', 'Box Topper'],
    ['Shadow Lugia (Nintendo World Promo)', null, 'Shadow Lugia', 'Nintendo World Promo'],
    ['Miraidon ex (Unnumbered)', null, 'Miraidon ex', undefined],
    ['Greninja V-UNION', null, 'Greninja V-UNION', undefined],
  ];
  for (const [raw, number, name, origin] of cases) {
    const c = one(raw, number);
    assert.ok(c, `${raw} is kept`);
    assert.deepEqual([c.name, c.ext.origin], [name, origin], raw);
  }
  assert.equal(one('Greninja V-UNION', null).number, '', 'numberless Jumbo: empty number');
  // Odd ones from the real set.
  assert.equal(one('Palkia & Dialga Legends - 101/102 + 102/102 (Single Oversized Promo)', '101/102').name, 'Palkia & Dialga Legends');
  assert.equal(one('Mabosstiff ex - Jumbo Card', '086').name, 'Mabosstiff ex');
  assert.deepEqual([one('Grovyle - 004 (e-League) [Winner]', '004').name, one('Grovyle - 004 (e-League) [Winner]', '004').ext.origin], ['Grovyle', 'e-League Winner']);
  // Outside Jumbo sets nothing changes: numberless products are still dropped, qualifiers kept.
  const reg = prepareSets([{ id: 1, name: 'XY Black Star Promos', published_on: '2014-01-01' }])[0];
  assert.equal(mapProduct({ id: 2, name: 'Shadow Lugia (Nintendo World Promo)', number: null }, reg), null);
  assert.equal(mapProduct({ id: 3, name: 'Pikachu (Cosmos Holo)', number: 'XY1' }, reg).name, 'Pikachu (Cosmos Holo)');
  assert.ok(isJumboSet('Jumbo Cards') && !isJumboSet('Jumbled Promos'));
});

test('Open TCG API products and prices', () => {
  const group = prepareSets([{ id: 23237, name: 'SV: Scarlet & Violet 151', abbreviation: 'MEW', published_on: '2023-09-22' }])[0];
  const card = mapProduct({ id: 502552, name: 'Bulbasaur - 001/165', number: '001/165', rarity: 'Common' }, group);
  assert.equal(card.id, 'tcg:502552');
  assert.equal(card.name, 'Bulbasaur');
  assert.deepEqual([card.number, card.printedTotal, card.setName, card.ext.series], ['001', '165', 'Scarlet & Violet 151', 'Scarlet & Violet']);
  assert.equal(card.imageLarge, 'https://tcgplayer-cdn.tcgplayer.com/product/502552_400w.jpg');
  const alt = mapProduct({ id: 246688, name: 'Leafeon V (Alternate Full Art)', number: '167/203' }, group);
  assert.equal(alt.name, 'Leafeon V (Alternate Full Art)');
  assert.equal(alt.ext.baseName, 'Leafeon V');
  assert.equal(mapProduct({ id: 1, name: 'Evolving Skies Booster Box', number: null }, group), null);
  const [q] = mapPricing({ prices: { 42346: { tcg: { Holofoil: { low: 43.5, market: 75.55 } } }, 1: { tcg: { Normal: { low: 1 } } } } }, new Set(['tcg:42346', 'tcg:1']));
  assert.deepEqual([q.cardId, q.variant, q.data.market, q.data.low], ['tcg:42346', 'holofoil', 75.55, 43.5]);
  assert.equal(variantKey('1st Edition Holofoil'), '1stEditionHolofoil');
  assert.equal(variantKey('Reverse Holofoil'), 'reverseHolofoil');
});

test('utils', () => {
  const rows = [...parseCSV('id,"product-name",price\n1,"Charizard, Holo",$1.00\n2,"Say ""hi""",3\n')];
  assert.equal(rows[0]['product-name'], 'Charizard, Holo');
  assert.equal(rows[1]['product-name'], 'Say "hi"');
  assert.equal(money('$1,234.56'), 1234.56);
  assert.ok(similarity('Charizard', 'Charizrd') > 0.85);
});

test('catalog lists the regular printing first, not the priciest', () => {
  const order = (vs) => vs.slice().sort(byPrinting).map((v) => v[0]);
  assert.deepEqual(order([['reverseHolofoil', 0.25], ['normal', 0.16]]), ['normal', 'reverseHolofoil']);
  assert.deepEqual(order([['reverseHolofoil', 0.4], ['holofoil', 0.24]]), ['holofoil', 'reverseHolofoil']);
  assert.deepEqual(order([['1stEditionHolofoil', 9000], ['unlimitedHolofoil', 400]]), ['unlimitedHolofoil', '1stEditionHolofoil']);
  assert.deepEqual(order([['1stEditionNormal', 30], ['normal', 2]]), ['normal', '1stEditionNormal']);
});

test('Jumbo cards get no Raw to Graded spread', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { computeSpreads } = await import('../src/engine/grading.js');
  const db = openDatabase(':memory:');
  for (const [id, set] of [['tcg:1', 'XY Promos'], ['tcg:2', 'Jumbo Cards']]) {
    db.run(`INSERT INTO cards (id, game, name, set_name, number, release_date) VALUES (?, 'pokemon', 'Charizard EX', ?, 'XY121', '2016-01-01')`, id, set);
    db.run(`INSERT INTO valuations (card_id, variant, raw, confidence, sources, g9, psa10, volume, updated_at) VALUES (?, 'holofoil', 200, 1, 1, 400, 1500, 50, 0)`, id);
  }
  computeSpreads(db, { grading: 25, shipping: 5, sellFee: 0.13 });
  assert.deepEqual(db.all('SELECT card_id FROM spreads').map((r) => r.card_id), ['tcg:1']);
});

test('history is thinned to daily, weekly for two years, then monthly, and never cut off', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { compactHistory } = await import('../src/engine/valuation.js');
  const db = openDatabase(':memory:');
  const now = Date.UTC(2026, 11, 19);
  const day = (n) => new Date(now - n * 86400_000).toISOString().slice(0, 10);
  for (let n = 0; n <= 4 * 365; n++) db.run('INSERT INTO history (card_id, variant, day, raw) VALUES (?,?,?,?)', 'tcg:1', 'normal', day(n), 5 + (n % 7));
  compactHistory(db, now);
  const rows = db.all('SELECT day FROM history ORDER BY day').map((r) => r.day);
  const age = (d) => Math.round((now - Date.parse(d)) / 86400_000);
  assert.ok(rows.filter((d) => age(d) <= 120).length >= 120, 'every recent day is kept');
  assert.ok(rows.filter((d) => age(d) > 120 && age(d) <= 730).every((d) => new Date(d).getUTCDay() === 1), 'weekly for two years');
  assert.ok(rows.filter((d) => age(d) > 730).every((d) => new Date(d).getUTCDate() <= 7 && new Date(d).getUTCDay() === 1), 'monthly after that');
  assert.ok(age(rows[0]) > 1300, 'the oldest points are still there');
  assert.ok(rows.length < 400, `stays small: ${rows.length} points`);
});

/**
 * Dips have to be believable.
 *
 * A real card slipping 25% is a deal worth showing. A card that "fell" 99% did not fall: the price
 * source changed its mind. A Shadowless 1st Edition Charizard went from $100,000 to $500 in a day,
 * and whichever of those two is wrong, calling it "down 99% from its median" would be a lie.
 */
function dipDb({ median, now }) {
  const db = openDatabase(':memory:');
  db.run(`INSERT INTO cards (id, game, name, set_name, number) VALUES ('tcg:1', 'pokemon', 'Charizard', 'Base Set', '004')`);
  db.run(`INSERT INTO valuations (card_id, variant, raw, confidence, updated_at) VALUES ('tcg:1', 'holofoil', ?, 0.9, ?)`, now, Date.now());
  // Twelve days of history ending two days ago, so the base window is long enough to count.
  for (let i = 14; i >= 2; i--) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:1', 'holofoil', ?, ?)`, day, median);
  }
  return db;
}

/** computeSignals writes its findings to the signals table and returns how many it wrote. */
function dips({ median, now }) {
  const db = dipDb({ median, now });
  computeSignals(db, { costs: {} });
  return db.all(`SELECT * FROM signals WHERE kind = 'dip'`);
}

test('a believable dip is reported', () => {
  const [dip, ...rest] = dips({ median: 100, now: 70 });
  assert.ok(dip, 'down 30% from the median should be a dip');
  assert.equal(rest.length, 0);
  assert.equal(JSON.parse(dip.data).median30, 100);
});

test('a dip too shallow to matter is not reported', () => {
  assert.deepEqual(dips({ median: 100, now: 90 }), [], 'down 10% is noise, not a dip');
});

test('a collapse too large to believe is not reported as a dip', () => {
  assert.deepEqual(dips({ median: 100000, now: 500 }), [],
    'a 200x move is the source changing its mind, not a card going on sale');
});

test('a condition the source does not price falls to the nearest one it does', () => {
  // Real numbers: Shining Celebi, Neo Destiny, Unlimited Holo, 27 Dec 2026. The source prices LP,
  // MP and DMG for it and no Heavily Played at all — true of 42% of printings that carry any
  // condition price. Valuing an HP copy at the Near Mint 949.99 was the bug.
  const v = { raw: 949.99, cond: { LP: 598, MP: 385.34, DMG: 225 } };
  assert.equal(holdingValue({ condition: 'HP' }, v).value, 225);
  assert.equal(holdingValue({ condition: 'HP' }, v).basis, 'DMG');

  // Step down before up: a copy is never worth more than one in better condition, so a missing
  // price resolves to a worse one where there is one.
  assert.equal(conditionPrice('MP', { LP: 10, HP: 4 }).from, 'HP');
  // Nothing worse is priced, so step up, and to the closest.
  assert.equal(conditionPrice('DMG', { NM: 99, LP: 10, MP: 7 }).from, 'MP');
  // Near Mint is the raw price itself, not a condition lookup, and unknown codes are left alone.
  assert.equal(conditionPrice('NM', { LP: 10 }).price, null);
  assert.equal(conditionPrice('what', { LP: 10 }).price, null);
  // No condition prices at all: the caller falls back to Near Mint, which stays correct.
  assert.equal(conditionPrice('HP', undefined).price, null);
  assert.equal(holdingValue({ condition: 'HP' }, { raw: 12 }).basis, 'raw');
  // A zero is not a price.
  assert.equal(conditionPrice('MP', { MP: 0, LP: 5 }).from, 'LP');
});
