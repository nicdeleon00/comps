import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeOver } from '../src/lib/sealedChange.ts';

const now = Date.parse('2027-02-10T12:00:00Z');

test('a change needs a price saved that long ago', () => {
  const pts = [{ d: '2027-02-01', v: 80 }, { d: '2027-02-03', v: 100 }];
  assert.equal(changeOver(pts, 110, 7, now)!.toFixed(2), '0.10');
  assert.equal(changeOver(pts, 110, 30, now), null);
  assert.equal(changeOver(pts.slice(0, 0), 110, 7, now), null);
  assert.equal(changeOver(pts, null, 7, now), null);
  assert.equal(changeOver([{ d: '2027-01-01', v: 50 }], 110, 7, now), null, 'too old to call it 7 days');
});
