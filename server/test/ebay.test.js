// What happens the day the two eBay keys are added, against a fake eBay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { createSettings } from '../src/settings.js';
import { scanListings } from '../src/engine/listings.js';
import { computeSignals } from '../src/engine/signals.js';

test('with keys set, a cheap clean listing is kept and shows as a live deal', async (t) => {
  const db = openDatabase(':memory:');
  db.run(`INSERT INTO cards (id, game, name, base_name, set_name, number, printed_total, updated_at) VALUES ('tcg:1','pokemon','Charizard','Charizard','Base Set','4','102',0)`);
  db.run(`INSERT INTO valuations (card_id, variant, raw, confidence, updated_at) VALUES ('tcg:1','holofoil',100,0.9,0)`);
  const item = (id, title, price) => ({ itemId: id, title, price: { value: price, currency: 'USD' }, itemWebUrl: 'https://www.ebay.com/itm/1', seller: { username: 's', feedbackPercentage: '99.8' }, buyingOptions: ['FIXED_PRICE'] });
  t.mock.method(globalThis, 'fetch', async (url) => new Response(JSON.stringify(String(url).includes('oauth2/token')
    ? { access_token: 'x', expires_in: 7200 }
    : { itemSummaries: [item('a', 'Charizard 4/102 Base Set Holo', 60), item('b', 'Charizard 4/102 PROXY', 40)] }), { status: 200, headers: { 'content-type': 'application/json' } }));

  const settings = { ...createSettings(db).get(), ebayClientId: 'id', ebayClientSecret: 'secret' };
  assert.deepEqual(await scanListings(db, settings), { scanned: 1, kept: 1 });
  computeSignals(db, { costs: createSettings(db).grading() });
  const deal = db.get(`SELECT price, value FROM signals WHERE kind = 'listing'`);
  assert.equal(deal.price, 60);
});
