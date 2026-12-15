import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { alertLine, buildMessages, runPriceAlerts, currentPrices, CAPS } from '../src/alerts.js';

const cards = new Map([
  ['tcg:1', { id: 'tcg:1', name: 'Umbreon VMAX', number: '215', printed_total: '203', set_name: 'Evolving Skies' }],
  ['tcg:2', { id: 'tcg:2', name: 'Charizard EX', number: 'XY121', printed_total: null, set_name: 'Jumbo Cards' }],
]);

test('alert lines read like the spec, with Jumbo marked', () => {
  assert.equal(alertLine(cards.get('tcg:1'), 1980, 2000), 'Umbreon VMAX 215/203 · $1,980 (target $2,000)');
  assert.equal(alertLine(cards.get('tcg:2'), 12.5, 15), 'Charizard EX XY121 · Jumbo · $12.50 (target $15.00)');
});

test('one message per topic: title, at most 5 lines then "+N more", no tags, click to the watchlist', () => {
  const rows = [];
  for (let i = 0; i < 7; i++) rows.push({ topic: 'comps-aaaaaaaaaaaaaaaa', card_key: 'tcg:1|holofoil', price: 1900 + i, target: 2000 });
  rows.push({ topic: 'comps-bbbbbbbbbbbbbbbb', card_key: 'tcg:2|holofoil', price: 12.5, target: 15 });
  rows.push({ topic: 'bad topic; rm -rf', card_key: 'tcg:2|holofoil', price: 1, target: 15 });
  const msgs = buildMessages(rows, cards, { site: 'https://x.github.io/comps/' });
  assert.equal(msgs.length, 2, 'invalid topics are dropped');
  const [a, b] = msgs;
  assert.equal(a.body.title, '7 cards reached your target');
  assert.equal(a.body.message.split('\n').length, 6);
  assert.equal(a.body.message.split('\n').at(-1), '+2 more');
  assert.equal(b.body.title, '1 card reached your target');
  assert.equal(b.body.click, 'https://x.github.io/comps/watchlist');
  assert.equal(b.body.priority, 3);
  assert.equal(b.body.tags, undefined);
});

function fakeDb() {
  const db = openDatabase(':memory:');
  db.run(`INSERT INTO cards (id, game, name, set_name, number, printed_total) VALUES ('tcg:1', 'pokemon', 'Umbreon VMAX', 'Evolving Skies', '215', '203')`);
  db.run(`INSERT INTO valuations (card_id, variant, raw, confidence, sources, updated_at) VALUES ('tcg:1', 'holofoil', 1980, 1, 1, 0)`);
  return db;
}

test('the job: prices in, messages out, sent ones marked; stops at ntfy 429; skips without a key', async () => {
  const db = fakeDb();
  assert.deepEqual(currentPrices(db), { 'tcg:1|holofoil': 1980 });
  assert.deepEqual(await runPriceAlerts(db, { supabaseUrl: 'https://s', serviceKey: '' }), { skipped: true, sent: 0, cards: 0 });

  const topics = ['comps-aaaaaaaaaaaaaaaa', 'comps-bbbbbbbbbbbbbbbb', 'comps-cccccccccccccccc'];
  const calls = [];
  let ntfyCalls = 0;
  const fake = (statusFor) => async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push([url, body]);
    if (url.endsWith('/rpc/due_price_alerts')) {
      assert.equal(init.headers.Authorization, 'Bearer k');
      assert.deepEqual(body, { p_prices: { 'tcg:1|holofoil': 1980 } });
      return new Response(JSON.stringify(topics.map((topic) => ({ topic, card_key: 'tcg:1|holofoil', price: 1980, target: 2000 }))));
    }
    if (url.endsWith('/rpc/mark_price_alerts')) return new Response('1');
    ntfyCalls++;
    return new Response('{}', { status: statusFor(ntfyCalls) });
  };
  const ok = await runPriceAlerts(db, { supabaseUrl: 'https://s/', serviceKey: 'k', fetchImpl: fake(() => 200) });
  assert.deepEqual(ok, { sent: 3, cards: 3 });
  assert.equal(calls.filter(([u]) => u.endsWith('/rpc/mark_price_alerts')).length, 3);
  assert.equal(calls.find(([u]) => u === 'https://ntfy.sh')[1].message, 'Umbreon VMAX 215/203 · $1,980 (target $2,000)');

  calls.length = 0; ntfyCalls = 0;
  const limited = await runPriceAlerts(db, { supabaseUrl: 'https://s', serviceKey: 'k', fetchImpl: fake((n) => (n === 2 ? 429 : 200)) });
  assert.deepEqual(limited, { sent: 1, cards: 1 }, 'stops at the first 429, and only what was sent is marked');
  assert.equal(ntfyCalls, 2);
  assert.equal(calls.filter(([u]) => u.endsWith('/rpc/mark_price_alerts')).length, 1);
  assert.equal(CAPS.perRun, 500);
});
