import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openDatabase } from '../src/db.js';

/**
 * Quotes from a price source we no longer call are cleared when the database is opened.
 *
 * 'ppt' (Pokémon Price Tracker) was retired on 18 December with Cardmarket and PriceCharting, but
 * only those two were listed here, so 2,112 ppt rows stayed in the live database. Nothing priced
 * from them — valuate and signals both ask for 'tcgplayer' alone — but the card page builds a
 * source panel per source, so it went on showing a $15,000 PSA 10 under a heading reading `ppt`
 * beside a $91.74 market price, nine days after the last call to that provider.
 */
test('quotes from a retired price source are cleared when the database opens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'comps-db-'));
  const file = join(dir, 'test.db');
  try {
    let db = openDatabase(file);
    const put = (source, data) => db.run(
      `INSERT INTO quotes (card_id, variant, source, currency, data, updated_at) VALUES ('tcg:1', 'holofoil', ?, 'USD', ?, 1)`,
      source, JSON.stringify(data));
    put('ppt', { psa10: 15000, g9: 582, fetchedAt: 1796180596552 });
    put('cardmarket', { trend: 90 });
    put('pricecharting', { ungraded: 400 });
    put('tcgplayer', { market: 91.74, low: 68.84 });
    put('tcgtracking', { cond: { LP: 50 } });
    db.close?.();

    db = openDatabase(file);
    const left = db.all('SELECT source FROM quotes ORDER BY source').map((r) => r.source);
    // The two live sources stay; every retired one goes.
    assert.deepEqual(left, ['tcgplayer', 'tcgtracking']);
    db.close?.();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
