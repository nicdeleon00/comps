import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doubtfulFrom, confidenceLabel } from '../src/lib/priceDoubt.ts';


const days = (v: number, n = 10) => Array.from({ length: n }, (_, i) => ({ d: `2026-12-${String(i + 1).padStart(2, '0')}`, v }));

test('flags only a move far outside the usual price', () => {
  assert.equal(doubtfulFrom(days(100_000), 500, '2026-12-27'), 100_000);
  assert.equal(doubtfulFrom(days(12), 148, '2026-12-27'), 12);
  assert.equal(doubtfulFrom(days(100), 250, '2026-12-27'), null);
  assert.equal(doubtfulFrom(days(0.1), 2, '2026-12-27'), null, 'pennies');
  assert.equal(doubtfulFrom(days(100, 3), 500, '2026-12-27'), null, 'too little history');
  assert.equal(doubtfulFrom(days(100), 500, '2028-06-01'), null, 'history too old');
});

/**
 * The note and the line under it have to agree.
 *
 * The confidence score counts sources and freshness, so one source repeating a single odd price all
 * week still scores high — which is exactly when the note says the price moved further than we
 * believe. A page that warns you and reassures you in the same breath has told you nothing.
 */
test('a doubtful price never also reads as high confidence', () => {
  assert.equal(confidenceLabel(0.95, 1), 'High confidence · 1 source');
  assert.equal(confidenceLabel(0.95, 1, true), 'Price in doubt · 1 source');
  assert.equal(confidenceLabel(0.65, 2, true), 'Price in doubt · 2 sources');
});

test('confidence still speaks normally when the price is believable', () => {
  assert.equal(confidenceLabel(0.65, 2), 'Good confidence · 2 sources');
  assert.equal(confidenceLabel(0.3, 1), 'Thin data · 1 source');
  assert.equal(confidenceLabel(null, 3), '');
});
