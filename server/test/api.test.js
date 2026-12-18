import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { createSettings } from '../src/settings.js';
import { createJobs } from '../src/jobs.js';
import { createApi } from '../src/api.js';
import { seedDemo } from '../src/demo.js';
import { upsertCards, upsertQuotes } from '../src/store.js';

function setup() {
  const db = openDatabase(':memory:');
  const settings = createSettings(db);
  const jobs = createJobs(db, settings);
  seedDemo(db, settings);
  jobs.recompute();
  const api = createApi({ db, settings, jobs });
  return { db, settings, jobs, api };
}

test('market, deals and spreads come back populated and sorted', async () => {
  const { api } = setup();
  const m = await api('GET', '/api/market', {});
  assert.ok(m.deals.length > 0);
  const d = await api('GET', '/api/deals', { limit: '100' });
  for (let i = 1; i < d.items.length; i++) assert.ok(d.items[i - 1].score >= d.items[i].score);
  // The Open TCG API has no graded prices, so there are no raw-to-graded spreads.
  assert.equal((await api('GET', '/api/spreads', { limit: '100' })).items.length, 0);
});

test('card detail has the API price, history and links', async () => {
  const { api } = setup();
  const d = await api('GET', '/api/cards/tcg:42382', {});
  assert.equal(d.card.name, 'Charizard');
  assert.ok(d.variants[0].price > 0);
  assert.deepEqual(d.variants[0].sources.map((q) => q.source), ['tcgplayer']);
  assert.ok(d.history.holofoil.length > 100);
  assert.ok(d.links.ebaySold.includes('LH_Sold=1'));
});

test('collection: edit, delete and add copies (graded copies use the raw price: the API has no graded prices)', async () => {
  const { api } = setup();
  const h = (await api('GET', '/api/collection', {})).items[0];
  const edited = await api('PATCH', `/api/collection/${h.id}`, {}, { quantity: 9 });
  assert.equal(edited.quantity, 9);
  await api('DELETE', `/api/collection/${h.id}`, {});
  const after = await api('GET', '/api/collection', {});
  assert.ok(!after.items.some((x) => x.id === h.id));
  const created = await api('POST', '/api/collection', {}, { cardId: 'tcg:900005', grader: 'PSA', grade: '10' });
  assert.equal(created.name, 'Pikachu');
  assert.equal(created.basis, 'raw');
});

test('settings never leak secrets and ignore masked echoes', async () => {
  const { api, settings } = setup();
  await api('PUT', '/api/settings', {}, { ebayClientSecret: 'secret-token-1234' });
  const pub = await api('GET', '/api/settings', {});
  assert.equal(pub.ebayClientSecret, '••••1234');
  await api('PUT', '/api/settings', {}, { ebayClientSecret: '••••1234', gradingFee: 30 });
  assert.equal(settings.get().ebayClientSecret, 'secret-token-1234');
  assert.equal(settings.get().gradingFee, 30);
});

test('sets endpoint groups cards by set with values', async () => {
  const { api } = setup();
  const sets = await api('GET', '/api/sets', {});
  assert.ok(sets.items.length >= 5);
  const evs = sets.items.find((s) => s.name === 'Evolving Skies');
  assert.ok(evs.value > 1000);
  const detail = await api('GET', `/api/sets/${evs.id}`, {});
  assert.equal(detail.cards[0].name, 'Umbreon VMAX (Alternate Art Secret)');
  const filtered = await api('GET', '/api/deals', { series: 'Wizards of the Coast', limit: '100' });
  assert.ok(filtered.items.every((d) => d.card.series === 'Wizards of the Coast'));
});

test('reprint products are flagged so the scanner prefers the original printing', async () => {
  const { reprintGroups } = await import('../src/engine/printings.js');
  const db = openDatabase(':memory:');
  const set = (id, name, released) => db.run('INSERT INTO sets (id, name, code, series, released, supplemental, modified, cards) VALUES (?,?,?,?,?,?,?,?)', id, name, null, 'Scarlet & Violet', released, 0, null, 12);
  set('1', 'Obsidian Flames', '2023-08-11');
  set('2', 'Holiday Reprints', '2024-11-01');
  set('3', 'Prize Pack Series Cards', '2022-01-01');
  const card = (gid, i, name) => ({ id: `tcg:${gid}${String(i).padStart(3, '0')}`, game: 'pokemon', name, number: String(i).padStart(3, '0'), printedTotal: '197', ext: { groupId: gid, baseName: name } });
  const cards = [];
  for (let i = 1; i <= 12; i++) {
    cards.push(card('1', i, `Mon ${i}`));
    cards.push(card('2', i, i <= 9 ? `Mon ${i}` : `New ${i}`)); // 9 of 12 repeat Obsidian Flames
  }
  cards.push(card('3', 1, 'Mon 1'));
  upsertCards(db, cards);
  const alt = reprintGroups(db);
  assert.ok(alt.has('2'), 'mostly repeats an earlier set');
  assert.ok(alt.has('3'), 'known reprint product, by name');
  assert.ok(!alt.has('1'), 'the original set');
});

test('card detail carries condition prices and when they were fetched', async () => {
  const { db, api } = setup();
  const d0 = await api('GET', '/api/cards/tcg:42382', {});
  const variant = d0.variants[0].variant;
  upsertQuotes(db, [{ cardId: 'tcg:42382', variant, source: 'tcgtracking', currency: 'USD', data: { found: true, cond: { LP: 300, HP: 120 }, fetchedAt: 1_700_000_000_000 }, updatedAt: 1_700_000_000_000 }]);
  const v = (await api('GET', '/api/cards/tcg:42382', {})).variants.find((x) => x.variant === variant);
  assert.deepEqual(v.cond, { LP: 300, HP: 120 });
  assert.equal(v.condAt, 1_700_000_000_000);
});

test('regular and Jumbo sizes link to each other', async () => {
  const { db, api } = setup();
  const card = (id, name, set, number) => db.run(`INSERT INTO cards (id, game, name, set_name, number, release_date, ext) VALUES (?, 'pokemon', ?, ?, ?, '2016-01-01', '{}')`, id, name, set, number);
  card('tcg:900', 'Charizard EX', 'XY Promos', 'XY121');
  card('tcg:901', 'Charizard EX', 'Jumbo Cards', 'XY121');
  card('tcg:902', 'Blastoise EX', 'Jumbo Cards', 'XY122');
  db.run(`INSERT INTO valuations (card_id, variant, raw, confidence, sources, updated_at) VALUES ('tcg:901', 'holofoil', 839.62, 1, 1, 0)`);
  assert.equal((await api('GET', '/api/cards/tcg:900/size', {})).other.id, 'tcg:901');
  assert.equal((await api('GET', '/api/cards/tcg:900/size', {})).other.price, 839.62);
  assert.equal((await api('GET', '/api/cards/tcg:901/size', {})).other.id, 'tcg:900');
  assert.equal((await api('GET', '/api/cards/tcg:902/size', {})).other, null);
});
