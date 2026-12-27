import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saleList } from '../src/lib/saleList.ts';

test('dearest first, honest about Near Mint prices and cards without one', () => {
  const out = saleList([
    { name: 'Pikachu', setName: 'Base Set', number: '58', variant: 'normal', condition: 'LP', quantity: 2, value: 3, basis: 'raw' },
    { name: 'Charizard', setName: 'Base Set', number: '4', variant: 'holofoil', grader: 'PSA', grade: '9', quantity: 1, value: 1500, basis: 'g9' },
    { name: 'Mystery', quantity: 1, value: null },
  ]).split('\n');
  assert.equal(out[0], 'Charizard · Base Set #4 · Holo · PSA 9 — $1,500.00');
  assert.equal(out[1], '2× Pikachu · Base Set #58 · LP — $3.00 each (Near Mint price)');
  assert.equal(out[2], 'Mystery · NM — no market price');
  assert.equal(out[4], 'Market total: $1,506.00 (1 without a price not counted)');
});
