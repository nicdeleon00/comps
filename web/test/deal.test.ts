import { test } from 'node:test';
import assert from 'node:assert/strict';
import { side } from '../src/lib/deal.ts';
import { missingList } from '../src/lib/missingList.ts';

test('a side counts at its percentage plus cash, and says what had no price', () => {
  assert.deepEqual(side([{ price: 10, quantity: 2 }, { price: null, quantity: 1 }], 70, 5), { market: 20, unpriced: 1, counted: 19 });
});

test('the missing list counts printings in master mode and cards otherwise', () => {
  const p = (label: string, price: number | null, have = 0) => ({ cardId: 'x', variant: label, label, short: label, price, have });
  const slot = { key: 'k', number: '4', name: 'Charizard', rarity: null, cardId: 'x', image: '', imageLarge: '', printings: [p('Holo', 100, 1), p('Reverse Holo', 40)] };
  assert.match(missingList('Base', [slot], 'master'), /^Base: 1 missing\n#4 Charizard · Reverse Holo — \$40\.00/);
  assert.equal(missingList('Base', [slot], 'base'), 'Base: nothing missing.');
});
