import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicateIds, movers, splitPaid } from '../src/lib/sellerTools.ts';

const h = (id: string, extra = {}) => ({ id, cardId: id, variant: 'h', grader: null, grade: null, quantity: 1, total: 10, value: 10, change7d: null, name: id, ...extra });

test('duplicates count copies across entries, not printings', () => {
  const d = duplicateIds([h('1', { cardId: 'a' }), h('2', { cardId: 'a' }), h('3', { cardId: 'a', variant: 'r' }), h('4', { quantity: 2 })]);
  assert.deepEqual([...d].sort(), ['1', '2', '4']);
});

test('movers are ranked by dollars, small ones left out', () => {
  const m = movers([h('up', { total: 110, change7d: 0.1 }), h('down', { total: 50, change7d: -0.5 }), h('tiny', { total: 2, change7d: 0.1 }), h('none')]);
  assert.deepEqual(m.map((x) => [x.h.id, Math.round(x.change)]), [['down', -50], ['up', 10]]);
});

test('a lot price splits by value and needs every value', () => {
  const s = splitPaid([h('a', { value: 30 }), h('b', { value: 10, quantity: 3 })], 30)!;
  assert.deepEqual([s.get('a'), s.get('b')], [15, 5]);
  assert.equal(splitPaid([h('a', { value: null })], 30), null);
});
