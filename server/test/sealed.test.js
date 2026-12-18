import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sealedType, isSealedAccessory, sealedTypeAlias } from '../src/sealed.js';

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

test('sealed products are stored with real market prices only', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { sealedRows, upsertSealed, updateSealedPrices, sealedIndex } = await import('../src/sealed.js');
  const db = openDatabase(':memory:');
  const prod = (id, name, number) => ({ productId: id, name, extendedData: number ? [{ name: 'Number', value: number }] : [] });
  const rows = sealedRows([prod(1, 'Surging Sparks Elite Trainer Box'), prod(2, 'Pikachu ex', '238/191'), prod(3, 'Surging Sparks Sleeves'), prod(4, 'Surging Sparks Build & Battle Box Display')], { groupId: 23651 });
  assert.deepEqual(rows.map((r) => [r.id, r.type]), [['tcg:1', 'Elite Trainer Box'], ['tcg:4', 'Build & Battle']]);
  upsertSealed(db, rows);
  updateSealedPrices(db, 23651, [{ productId: 1, marketPrice: 131.59, lowPrice: 114.99 }, { productId: 4, marketPrice: null, lowPrice: 635 }, { productId: 2, marketPrice: 9 }]);
  assert.deepEqual(sealedIndex(db).items.map((i) => [i[0], i[4], i[5]]), [[4, null, 635], [1, 131.59, 114.99]]);
});
