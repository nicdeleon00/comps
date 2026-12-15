import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeEV, ERA_RATES, eraOf } from '../src/engine/grading.js';
import { classifyListing, parseGrade } from '../src/engine/listings.js';
import { valuate, holdingValue, gradeKey } from '../src/engine/valuation.js';
import { scoreSignal } from '../src/engine/signals.js';
import { parseProductName, mapRow } from '../src/providers/pricecharting.js';
import { mapProduct, mapPrice, prepareGroups, cleanSetName, seriesFor, variantKey, isJumboSet } from '../src/providers/tcgcsv.js';
import { matchSets, quotesFromCard } from '../src/providers/tcgdex.js';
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

test('valuation: rejects an outlier source and weights the rest', () => {
  const v = valuate([
    { source: 'tcgplayer', data: { market: 100, low: 70 } },
    { source: 'cardmarket', data: { trend: 90 } },
    { source: 'pricecharting', data: { ungraded: 400 } },
  ], 1.1, null);
  // 400 is > 2.5x the median (99), so it's dropped.
  assert.ok(v.raw > 99 && v.raw < 100.5, String(v.raw));
  assert.equal(v.raw_low, 70);
});

test('holding value uses grade, then condition', () => {
  const v = { raw: 100, g9: 300, psa10: 900, bgs10: 1200 };
  assert.equal(holdingValue({ grader: 'PSA', grade: '10' }, v).value, 900);
  assert.equal(holdingValue({ grader: 'BGS', grade: '10' }, v).value, 1200);
  assert.equal(holdingValue({ grader: 'CGC', grade: '9' }, v).value, 300);
  // Played cards: a real price for the condition when known, otherwise the Near Mint price (never a made-up cut).
  assert.equal(holdingValue({ condition: 'LP' }, v).value, 100);
  assert.equal(holdingValue({ condition: 'LP' }, { ...v, cond: { LP: 71.5 } }).value, 71.5);
  assert.equal(holdingValue({ condition: 'LP' }, { ...v, cond: { LP: 71.5 } }).basis, 'LP');
  assert.equal(holdingValue({ condition: 'MP' }, { ...v, cond: { LP: 71.5 } }).value, 100);
  assert.equal(gradeKey('SGC', '9.5'), 'g95');
});

test('signal score is monotonic in discount', () => {
  const a = scoreSignal({ discount: 0.2, upside: 50, confidence: 0.8, kind: 'listing' });
  const b = scoreSignal({ discount: 0.4, upside: 50, confidence: 0.8, kind: 'listing' });
  assert.ok(b > a);
});

test('PriceCharting product names', () => {
  assert.deepEqual(parseProductName('Charizard [1st Edition] #4'), { base: 'Charizard', tags: ['1st Edition'], number: '4' });
  assert.deepEqual(parseProductName('Luka Doncic [Silver Prizm] #280'), { base: 'Luka Doncic', tags: ['Silver Prizm'], number: '280' });
  const m = mapRow({ id: '12', 'product-name': 'Pikachu #58', 'console-name': 'Pokemon Base Set', 'loose-price': '$7.50', 'graded-price': '$58.00', 'manual-only-price': '$420.00', 'sales-volume': '210' }, 'pokemon-cards');
  assert.equal(m.card.id, 'pc:12');
  assert.equal(m.card.setName, 'Base Set');
  assert.deepEqual([m.quote.data.ungraded, m.quote.data.g9, m.quote.data.psa10, m.quote.data.volume], [7.5, 58, 420, 210]);
});

// Shapes below are copied from live TCGCSV / TCGdex responses.
test('TCGCSV groups: set names and eras', () => {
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
  const gs = prepareGroups(Array.from({ length: 7 }, (_, i) => ({ groupId: i, name: `POP Series ${i}`, publishedOn: '2026-11-01T00:00:00' })));
  assert.equal(gs[0].released, null);
  assert.equal(gs[0].series, 'POP');
});

test('Jumbo cards: clean names, where they came from, and numberless ones kept', () => {
  const jumbo = prepareGroups([{ groupId: 1528, name: 'Jumbo Cards', publishedOn: '2011-01-01T00:00:00' }])[0];
  const one = (name, number) => mapProduct({ productId: 9, name, extendedData: number ? [{ name: 'Number', value: number }] : [] }, jumbo);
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
  const reg = prepareGroups([{ groupId: 1, name: 'XY Black Star Promos', publishedOn: '2014-01-01T00:00:00' }])[0];
  assert.equal(mapProduct({ productId: 2, name: 'Shadow Lugia (Nintendo World Promo)', extendedData: [] }, reg), null);
  assert.equal(mapProduct({ productId: 3, name: 'Pikachu (Cosmos Holo)', extendedData: [{ name: 'Number', value: 'XY1' }] }, reg).name, 'Pikachu (Cosmos Holo)');
  assert.ok(isJumboSet('Jumbo Cards') && !isJumboSet('Jumbled Promos'));
});

test('TCGCSV products and prices', () => {
  const group = prepareGroups([{ groupId: 23237, name: 'SV: Scarlet & Violet 151', abbreviation: 'MEW', publishedOn: '2023-09-22T00:00:00' }])[0];
  const card = mapProduct({ productId: 502552, name: 'Bulbasaur - 001/165', imageUrl: 'https://tcgplayer-cdn.tcgplayer.com/product/502552_200w.jpg', url: 'https://www.tcgplayer.com/product/502552',
    extendedData: [{ name: 'Number', value: '001/165' }, { name: 'Rarity', value: 'Common' }] }, group);
  assert.equal(card.id, 'tcg:502552');
  assert.equal(card.name, 'Bulbasaur');
  assert.deepEqual([card.number, card.printedTotal, card.setName, card.ext.series], ['001', '165', 'Scarlet & Violet 151', 'Scarlet & Violet']);
  assert.equal(card.imageLarge, 'https://tcgplayer-cdn.tcgplayer.com/product/502552_400w.jpg');
  const alt = mapProduct({ productId: 246688, name: 'Leafeon V (Alternate Full Art)', extendedData: [{ name: 'Number', value: '167/203' }] }, group);
  assert.equal(alt.name, 'Leafeon V (Alternate Full Art)');
  assert.equal(alt.ext.baseName, 'Leafeon V');
  assert.equal(mapProduct({ productId: 1, name: 'Evolving Skies Booster Box', extendedData: [] }, group), null);
  const q = mapPrice({ productId: 42346, lowPrice: 43.5, midPrice: 55.0, highPrice: 1499.99, marketPrice: 75.55, directLowPrice: null, subTypeName: 'Holofoil' });
  assert.deepEqual([q.cardId, q.variant, q.data.market, q.data.low], ['tcg:42346', 'holofoil', 75.55, 43.5]);
  assert.equal(variantKey('1st Edition Holofoil'), '1stEditionHolofoil');
  assert.equal(variantKey('Reverse Holofoil'), 'reverseHolofoil');
});

test('TCGdex: set matching and Cardmarket prices by TCGplayer product id', () => {
  const m = matchSets([{ id: '23237', name: 'Scarlet & Violet 151', total: '165' }, { id: '604', name: 'Base Set', total: '102' }],
    [{ id: 'sv03.5', name: '151', official: 165 }, { id: 'base1', name: 'Base Set', official: 102 }, { id: 'base4', name: 'Base Set 2', official: 130 }]);
  assert.equal(m.get('23237'), 'sv03.5');
  assert.equal(m.get('604'), 'base1');
  const card = { variants_detailed: [
    { type: 'holo', subtype: 'unlimited', thirdParty: { cardmarket: 273699, tcgplayer: 42382 }, pricing: { cardmarket: { avg: 458.1, low: 99, trend: 490.62, avg1: 470.5, avg7: 398.82, avg30: 460.58, 'trend-holo': 123.63 } } },
    { type: 'holo', subtype: 'shadowless', thirdParty: { tcgplayer: 106999 }, pricing: { cardmarket: { trend: 3843.13 } } },
  ] };
  const qs = quotesFromCard(card, 42382, ['holofoil']);
  assert.equal(qs.length, 1);
  assert.deepEqual([qs[0].variant, qs[0].data.trend, qs[0].data.avg7], ['holofoil', 490.62, 398.82]);
  assert.equal(quotesFromCard(card, 555, ['holofoil']).length, 0);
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

test('graded prices: free lookups are budgeted, remembered and prioritised', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { refreshGraded, gradedFrom, pickCards, ttlDays } = await import('../src/providers/ppt.js');
  const { valuate } = await import('../src/engine/valuation.js');
  const db = openDatabase(':memory:');
  const now = Date.UTC(2026, 10, 4, 12);
  // Three cards worth grading, one too cheap, one pricey rarity (looked up after the sweet spot);
  // the 1st-edition printing must not be chosen over the regular one.
  for (const [id, variant, raw] of [['tcg:1', 'holofoil', 400], ['tcg:1', '1stEditionHolofoil', 9000], ['tcg:2', 'normal', 60], ['tcg:3', 'holofoil', 25], ['tcg:4', 'normal', 0.5], ['tcg:5', 'holofoil', 3000]]) {
    db.run('INSERT INTO valuations (card_id, variant, raw, confidence, sources, updated_at) VALUES (?,?,?,?,?,?)', id, variant, raw, 1, 1, now);
  }
  const shapes = {
    1: { data: [{ name: 'A', ebay: { salesByGrade: { psa10: { count: 40, smartMarketPrice: { price: 1500, confidence: 'high' } }, psa9: { medianPrice: 600 } }, salesVelocityWeekly: 3 } }] },
    2: { data: { name: 'B', ebay: { salesByGrade: { 'PSA 10': { averagePrice: 210 }, 'BGS 9.5': { marketPrice7Day: 150 } } } } },
    3: { data: [{ name: 'C', ebay: {} }] },
  };
  const calls = [];
  const fake = async (url, init) => {
    const pid = new URL(url).searchParams.get('tcgPlayerId');
    calls.push(pid);
    assert.equal(init.headers.Authorization, 'Bearer k');
    return new Response(JSON.stringify(shapes[pid]), { status: 200, headers: { 'x-ratelimit-cost': '3' } });
  };
  const settings = { pptApiKey: 'k', pptDailyCredits: 6, pptMinUsd: 2, pptMaxUsd: 5000 };
  // Budget of 6 credits = 2 cards: the most valuable never-seen ones, at their regular printing.
  assert.equal(await refreshGraded(db, settings, () => {}, { fetchImpl: fake, now, pause: 0 }), 2);
  assert.deepEqual(calls, ['1', '2']);
  const q1 = JSON.parse(db.get(`SELECT data FROM quotes WHERE card_id = 'tcg:1' AND source = 'ppt'`).data);
  assert.equal(db.get(`SELECT variant FROM quotes WHERE card_id = 'tcg:1' AND source = 'ppt'`).variant, 'holofoil');
  assert.deepEqual([q1.psa10, q1.g9, q1.volume], [1500, 600, 12]);
  // The layout of the first answer is kept (names only), so runs with no credits left can still show it.
  const kept = JSON.parse(db.get(`SELECT value FROM settings WHERE key = '_pptShape'`).value);
  assert.equal(kept.day, '2026-11-04');
  assert.equal(kept.cond, false);
  assert.ok(!JSON.stringify(kept).includes('1500'), 'no prices in the saved layout');
  // Same day: budget spent, nothing more is asked.
  assert.equal(await refreshGraded(db, settings, () => {}, { fetchImpl: fake, now: now + 3600e3, pause: 0 }), 0);
  assert.equal(calls.length, 2);
  // Next day: the cards never looked up (sweet spot before the pricey rarity); "no graded sales" is remembered too.
  await refreshGraded(db, settings, () => {}, { fetchImpl: fake, now: now + 86400e3, pause: 0 });
  assert.deepEqual(calls, ['1', '2', '3', '5']);
  assert.equal(JSON.parse(db.get(`SELECT data FROM quotes WHERE card_id = 'tcg:3'`).data).found, false);
  // A paid plan's credits don't fit in one run: it stops at the time limit, so the job can save.
  {
    const db2 = openDatabase(':memory:');
    for (let i = 1; i <= 6; i++) db2.run('INSERT INTO valuations (card_id, variant, raw, confidence, sources, updated_at) VALUES (?,?,?,?,?,?)', `tcg:${i}`, 'normal', 50 + i, 1, 1, now);
    let t = 0;
    const asked = [];
    const slow = async (url) => { asked.push(url); t += 10 * 60_000; return new Response(JSON.stringify({ data: [{ ebay: {} }] }), { status: 200 }); };
    await refreshGraded(db2, { ...settings, pptDailyCredits: 20000, pptMaxMinutes: 25 }, () => {}, { fetchImpl: slow, now, pause: 0, clock: () => t });
    assert.equal(asked.length, 3, 'stops once 25 minutes have passed');
  }
  assert.equal(pickCards(db, { limit: 10, minUsd: 2, maxUsd: 5000, now: now + 2 * 86400e3 }).length, 0, 'nothing is re-asked within weeks');
  assert.deepEqual(pickCards(db, { limit: 10, minUsd: 2, maxUsd: 5000, now: now + (ttlDays(400, true) + 1) * 86400e3 }).map((c) => c.card_id), ['tcg:1'], 'pricey cards are re-checked first when stale');
  // Other response shapes, and valuation picking the graded prices up.
  assert.deepEqual(gradedFrom(shapes[2].data), { psa10: 210, g95: 150, volume: null });
  const v = valuate([{ source: 'tcgplayer', data: { market: 400 } }, { source: 'ppt', data: q1 }], 1.1);
  assert.deepEqual([v.psa10, v.g9], [1500, 600]);
});

test('history backfill: samples days sensibly, imports kept printings once, never overwrites recorded points', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { backfillHistory, wantedDays, FIRST_DAY } = await import('../src/providers/history.js');
  const { compactHistory } = await import('../src/engine/valuation.js');
  const now = Date.UTC(2026, 10, 4, 12);
  const days = wantedDays(now);
  assert.equal(days[0], '2026-11-03', 'newest first, starting yesterday');
  assert.ok(days.slice(0, 90).every((d, i) => i === 0 || d < days[i - 1]), 'daily for 90 days');
  assert.ok(days.length > 130 && days.length < 190, `about 150 snapshots (${days.length})`);
  assert.ok(days.at(-1) >= FIRST_DAY);
  const old = days.filter((d) => d < '2025-11-04');
  assert.ok(old.every((d) => new Date(d).getUTCDay() === 1 && Number(d.slice(8)) <= 7), 'older than a year: first Monday of each month');

  const db = openDatabase(':memory:');
  for (const [id, variant, raw] of [['tcg:1', 'holofoil', 50], ['tcg:2', 'normal', 0.2]]) {
    db.run('INSERT INTO valuations (card_id, variant, raw, confidence, sources, updated_at) VALUES (?,?,?,?,?,?)', id, variant, raw, 1, 1, now);
  }
  db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:1', 'holofoil', '2026-11-03', 49)`); // recorded live
  const fetched = [];
  const fetchImpl = async (url) => {
    fetched.push(url.match(/prices-(.+)\.ppmd\.7z/)[1]);
    return url.includes('2026-11-01') ? new Response('', { status: 404 }) : new Response('7z bytes');
  };
  const extract = (file, day) => [[
    { productId: 1, subTypeName: 'Holofoil', marketPrice: 40 + Number(day.slice(8)) / 10 },
    { productId: 2, subTypeName: 'Normal', marketPrice: 0.2 },          // too cheap to keep
    { productId: 999, subTypeName: 'Normal', marketPrice: 10 },         // not in the catalog
  ]];
  const added = await backfillHistory(db, { historyMinUsd: 1 }, () => {}, { fetchImpl, extract, limit: 3, now, pause: 0 });
  assert.deepEqual(fetched, ['2026-11-03', '2026-11-02', '2026-11-01']);
  assert.equal(added, 2, 'the missing day is skipped, not counted');
  const pts = db.all(`SELECT day, raw FROM history WHERE card_id = 'tcg:1' ORDER BY day`);
  assert.deepEqual(pts.map((p) => [p.day, p.raw]), [['2026-11-02', 40.2], ['2026-11-03', 49]], 'recorded point kept as is');
  assert.equal(db.get(`SELECT COUNT(*) n FROM history WHERE card_id <> 'tcg:1'`).n, 0);
  // Next run continues where it left off.
  await backfillHistory(db, { historyMinUsd: 1 }, () => {}, { fetchImpl, extract, limit: 2, now, pause: 0 });
  assert.deepEqual(fetched.slice(3), ['2026-10-31', '2026-10-30']);
  // Compaction keeps the same shape the backfill imports.
  db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:1','holofoil','2025-03-11',1), ('tcg:1','holofoil','2025-03-03',1), ('tcg:1','holofoil','2026-06-02',1), ('tcg:1','holofoil','2026-06-01',1)`);
  compactHistory(db, now);
  const kept = db.all(`SELECT day FROM history WHERE day < '2026-07-01' ORDER BY day`).map((r) => r.day);
  assert.deepEqual(kept, ['2025-03-03', '2026-06-01'], 'first Monday of the month > 1 year; Mondays within the year');
});

test('condition prices are read from PokemonPriceTracker, never worked out from Near Mint', async () => {
  const { conditionsFrom } = await import('../src/providers/ppt.js');
  // A table of conditions…
  assert.deepEqual(conditionsFrom({ prices: { market: 10, conditions: { 'Near Mint': { price: 10 }, 'Lightly Played': { price: 8.25 }, Damaged: 2 } } }, 'holofoil'),
    { NM: 10, LP: 8.25, DMG: 2 });
  // …by printing, choosing the card's printing…
  assert.deepEqual(conditionsFrom({ prices: { variants: { Holofoil: { 'Lightly Played': { marketPrice: 30 } }, 'Reverse Holofoil': { 'Lightly Played': { marketPrice: 5 } } } } }, 'reverseHolofoil'),
    { LP: 5 });
  // …a list of rows, for the card's printing only…
  assert.deepEqual(conditionsFrom({ prices: { conditions: [
    { condition: 'Lightly Played', printing: 'Holofoil', price: 40 },
    { condition: 'Lightly Played', printing: 'Normal', price: 4 },
    { condition: 'Heavily Played', printing: 'Normal', market: 2 },
  ] } }, 'normal'), { LP: 4, HP: 2 });
  // …TCGplayer-style "Condition Printing" names and short names…
  assert.deepEqual(conditionsFrom({ prices: { 'Near Mint Holofoil': 20, 'Moderately Played Holofoil': 11, 'Moderately Played Reverse Holofoil': 3 } }, 'holofoil'),
    { NM: 20, MP: 11 });
  assert.deepEqual(conditionsFrom({ prices: { conditions: { NM: 9, LP: 7, low: 1 } } }, 'normal'), { NM: 9, LP: 7 });
  // The documented layout: price history by printing and condition (latest price).
  const hist = { printingsAvailable: ['Holofoil', 'Reverse Holofoil'], prices: { market: 20, primaryPrinting: 'Holofoil', variants: { Holofoil: { printing: 'Holofoil', marketPrice: 20, conditionUsed: 'Near Mint' } } },
    priceHistory: { variants: { Holofoil: { 'Near Mint': { latestPrice: 20, history: [] }, 'Lightly Played': { latestPrice: 16.5 }, 'Heavily Played': { latestPrice: 9 } }, 'Reverse Holofoil': { 'Lightly Played': { latestPrice: 4 } } } } };
  assert.deepEqual(conditionsFrom(hist, 'holofoil'), { NM: 20, LP: 16.5, HP: 9 });
  assert.deepEqual(conditionsFrom(hist, 'reverseHolofoil'), { LP: 4 });
  // An all-printings table is never used for a printing it might not be about.
  const mixed = { printingsAvailable: ['Holofoil', 'Reverse Holofoil'], prices: { primaryPrinting: 'Holofoil' }, priceHistory: { conditions: { 'Lightly Played': { latestPrice: 16 } } } };
  assert.deepEqual(conditionsFrom(mixed, 'holofoil'), { LP: 16 });
  assert.equal(conditionsFrom(mixed, 'reverseHolofoil'), null);
  // The per-printing Near Mint snapshot alone has no condition prices.
  assert.equal(conditionsFrom({ prices: { variants: { Normal: { printing: 'Normal', marketPrice: 3, lowPrice: 2, conditionUsed: 'Near Mint' } } } }, 'normal'), null);
  // …and nothing at all when there aren't any (no guessing).
  assert.equal(conditionsFrom({ prices: { market: 10, low: 8 } }, 'normal'), null);
  assert.equal(conditionsFrom({}, 'normal'), null);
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
