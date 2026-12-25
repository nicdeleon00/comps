import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealedType, isSealedAccessory, sealedTypeAlias } from '../src/sealed.js';
import { sealedIndex, sealedHistory } from '../src/sealed.js';
import { openDatabase } from '../src/db.js';
import { rebuildValuations } from '../src/engine/valuation.js';
import { currentPrices } from '../src/alerts.js';

test('product types follow the design order', () => {
  const cases = {
    'Surging Sparks Booster Box': 'Booster Box',
    'Surging Sparks Elite Trainer Box': 'Elite Trainer Box',
    'Surging Sparks Elite Trainer Box [Pokemon Center Exclusive]': 'Elite Trainer Box',
    'Surging Sparks Booster Bundle': 'Booster Bundle',
    'Surging Sparks Booster Pack': 'Booster Pack',
    'Surging Sparks Sleeved Booster Pack': 'Booster Pack',
    'Surging Sparks 3 Pack Blister': 'Blister',
    'Surging Sparks Pikachu Tin': 'Tin',
    'Surging Sparks Premium Collection': 'Collection Box',
    'Surging Sparks Build & Battle Box': 'Build & Battle',
    'Surging Sparks Booster Box Case': 'Booster Box',
    'Surging Sparks Elite Trainer Box Case': 'Elite Trainer Box',
    'Surging Sparks Build & Battle Box Display': 'Build & Battle',
    'Surging Sparks Mystery Item': 'Sealed',
  };
  for (const [name, type] of Object.entries(cases)) assert.equal(sealedType(name), type, name);
  assert.equal(sealedType('Surging Sparks Case'), 'Case');
  assert.equal(sealedType('Surging Sparks Display'), 'Display');
});

test('accessories and code cards are left out, sealed product is kept', () => {
  for (const n of ['Code Card - Surging Sparks Booster Pack', 'Pikachu Card Sleeves', 'Eevee Deck Box', 'Pokemon Playmat', 'Collector Binder']) assert.ok(isSealedAccessory(n), n);
  for (const n of ['Surging Sparks Booster Box', 'Surging Sparks Sleeved Booster Pack', 'Surging Sparks Elite Trainer Box']) assert.ok(!isSealedAccessory(n), n);
});

test('search aliases', () => {
  assert.equal(sealedTypeAlias('ETB'), 'Elite Trainer Box');
  assert.equal(sealedTypeAlias('bb'), 'Booster Box');
  assert.equal(sealedTypeAlias('charizard'), null);
});

test('the sealed export lists only products with a real market price', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { sealedIndex } = await import('../src/sealed.js');
  const db = openDatabase(':memory:');
  for (const [id, name, market, low] of [[1, 'Surging Sparks Elite Trainer Box', 131.59, 114.99], [4, 'Build & Battle Box Display', null, 635]]) {
    db.run('INSERT INTO sealed (id, name, set_id, type, market, low, image, updated_at) VALUES (?,?,?,?,?,?,?,?)', id, name, '23651', 'Sealed', market, low, null, 1);
  }
  assert.deepEqual(sealedIndex(db).items.map((i) => [i[0], i[4], i[5]]), [[1, 131.59, 114.99]]);
});

test('an older sealed table (keyed by group_id) is replaced on open', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  const { openDatabase } = await import('../src/db.js');
  const dir = mkdtempSync(join(tmpdir(), 'comps-'));
  const old = new DatabaseSync(join(dir, 'comps.db'));
  old.exec('CREATE TABLE sealed (id TEXT PRIMARY KEY, group_id TEXT, name TEXT, type TEXT, image TEXT, market REAL, low REAL, updated_at INTEGER)');
  old.close();
  const db = openDatabase(dir);
  assert.ok(db.all('PRAGMA table_info(sealed)').some((c) => c.name === 'set_id'));
});

test('sealed prices follow /pricing, are saved daily, and give a 7-day change only when a week is saved', () => {
  const db = openDatabase(':memory:');
  db.run(`INSERT INTO sealed (id, name, set_id, type, market, low, image, updated_at) VALUES (5,'Box','1','Booster Box',110,100,NULL,0)`);
  const now = Date.now();
  const ago = (n) => new Date(now - n * 86_400_000).toISOString().slice(0, 10);
  const row = () => sealedIndex(db, now).items[0];
  assert.equal(row()[7], null, 'no history yet');
  const save = (d, p) => db.run(`INSERT INTO history (card_id, variant, day, raw) VALUES ('tcg:5','sealed',?,?)`, d, p);
  save(ago(19), 50);
  assert.equal(row()[7], null, 'a price from 19 days ago is not a week ago');
  save(ago(7), 100);
  assert.equal(row()[7], 0.1);
  rebuildValuations(db);
  assert.equal(sealedHistory(db).get(5).at(-1)[1], 110, "today's price is saved");
  assert.equal(currentPrices(db)['tcg:5|sealed'], 110, 'watched boxes can alert');
});
