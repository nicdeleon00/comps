import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubtfulFrom } from '../src/lib/priceDoubt.ts';

const days = (v: number, n = 10) => Array.from({ length: n }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, '0')}`, v }));

test('flags only a move far outside the usual price', () => {
  assert.equal(doubtfulFrom(days(100_000), 500, '2026-12-27'), 100_000);
  assert.equal(doubtfulFrom(days(12), 148, '2026-12-27'), 12);
  assert.equal(doubtfulFrom(days(100), 250, '2026-12-27'), null);
  assert.equal(doubtfulFrom(days(0.1), 2, '2026-12-27'), null, 'pennies');
  assert.equal(doubtfulFrom(days(100, 3), 500, '2026-12-27'), null, 'too little history');
  assert.equal(doubtfulFrom(days(100), 500, '2028-06-01'), null, 'history too old');
});
