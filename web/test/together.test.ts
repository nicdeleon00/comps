import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, count } from '../src/lib/together.ts';

const c = (cardId: string, extra = {}) => ({ cardId, variant: 'holofoil', quantity: 1, ...extra });

test('cards split into both, only mine and only theirs, keeping whose copy is whose', () => {
  const r = compare([c('a'), c('a', { quantity: 2 }), c('b'), c('g', { grader: 'PSA', grade: '10' })], [c('a'), c('d'), c('g')]);
  assert.deepEqual(r.both.map((p) => [p.mine[0].cardId, count(p.mine), count(p.theirs)]), [['a', 3, 1]]);
  assert.deepEqual(r.onlyMine.map((p) => p.mine[0].cardId), ['b', 'g'], 'a graded copy is not the raw one');
  assert.deepEqual(r.onlyTheirs.map((p) => p.theirs[0].cardId), ['d', 'g']);
});
