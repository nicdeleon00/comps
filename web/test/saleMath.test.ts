import { test } from 'node:test';
import assert from 'node:assert/strict';
import { made, received, saleTotals, estimateFees } from '../src/lib/saleMath.ts';

test('profit only when the cost is known; undone sales count for nothing', () => {
  const a = { price: 50, fees: 6.5, cost: 20, quantity: 2 };
  assert.equal(received(a), 93.5);
  assert.equal(made(a), 53.5);
  assert.equal(made({ ...a, cost: null }), null);
  assert.deepEqual(saleTotals([a, { price: 10, fees: 0, cost: null, quantity: 1 }, { ...a, deleted: true }]), { cards: 3, received: 103.5, profit: 53.5, knownCards: 2 });
});

test('the fee estimate is the percentage of the total plus the fixed charge', () => {
  assert.equal(estimateFees(50, 2, 13.25, 0.4), 13.65);
  assert.equal(estimateFees(0, 1, 13.25, 0.4), 0);
});
