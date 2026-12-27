import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conditionPrice } from '../src/lib/conditions.ts';

test('a condition the source does not price falls to the nearest one it does', () => {
  // Real numbers: Shining Celebi, Neo Destiny, Unlimited Holo, 27 Dec 2026. The source prices LP,
  // MP and DMG for it and no Heavily Played at all — true of 42% of printings that carry any
  // condition price. Valuing a Heavily Played copy at the Near Mint 949.99 was the bug.
  const celebi = { LP: 598, MP: 385.34, DMG: 225 };
  assert.equal(conditionPrice('HP', celebi).price, 225);
  assert.equal(conditionPrice('HP', celebi).from, 'DMG');
  // The conditions it does price are unaffected.
  assert.equal(conditionPrice('LP', celebi).price, 598);
  assert.equal(conditionPrice('MP', celebi).price, 385.34);

  // More worn first: a copy is never worth more than one in better condition.
  assert.equal(conditionPrice('MP', { LP: 10, HP: 4 }).from, 'HP');
  // Nothing worse is priced, so step up, and only to the closest.
  assert.equal(conditionPrice('DMG', { NM: 99, LP: 10, MP: 7 }).from, 'MP');

  // Near Mint is the card's raw price, not a condition lookup; unknown codes are left alone.
  assert.equal(conditionPrice('NM', celebi).price, null);
  assert.equal(conditionPrice(null, celebi).price, null);
  assert.equal(conditionPrice('mint-ish', celebi).price, null);
  // Lower case is fine — the app stores upper case, imports may not.
  assert.equal(conditionPrice('hp', celebi).price, 225);

  // No condition prices at all: the caller keeps its Near Mint fallback, which is still right.
  assert.equal(conditionPrice('HP', undefined).price, null);
  assert.equal(conditionPrice('HP', {}).price, null);
  // A zero is not a price.
  assert.equal(conditionPrice('MP', { MP: 0, LP: 5 }).from, 'LP');
});
