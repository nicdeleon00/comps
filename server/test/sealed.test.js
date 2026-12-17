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
