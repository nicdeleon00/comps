import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * The JSON backup must keep every part of a holding that can't be worked out again.
 *
 * This is the file someone restores from after losing a phone, so a field missing here is a field
 * gone for good. Five were missing when this test was written — `game`, `sealedType`, `language`,
 * `customValue` and `binderId` — which meant a Chinese card came back as an English one priced off
 * the market rather than at the value its owner typed, and every card came back in Main whatever
 * binder it was filed in. The point of reading the type rather than listing fields again is that
 * the NEXT field added to Holding fails this test until someone decides where it belongs.
 */
const DERIVED = new Set([
  'imageUrl',        // rebuilt from the catalogue
  'basis',           // which price was used; recomputed on load
  'change7d',        // today's movement
  'variantResolved', // the catalogue's answer for a loose variant
  'value', 'total',  // priced again on load; kept anyway as a snapshot of the day
]);

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

function holdingFields(): string[] {
  const body = src('../src/lib/types.ts').split('export interface Holding {')[1].split('\n}')[0];
  return [...body.matchAll(/^\s*(\w+)\??\s*:/gm)].map((m) => m[1]);
}

function backupFields(): string[] {
  const list = src('../src/lib/backup.ts').split('const FIELDS = [')[1].split(']')[0];
  return [...list.matchAll(/'(\w+)'/g)].map((m) => m[1]);
}

test('the backup keeps every part of a holding that cannot be recomputed', () => {
  const kept = new Set(backupFields());
  const missing = holdingFields().filter((f) => !DERIVED.has(f) && !kept.has(f));
  assert.deepEqual(missing, [],
    `these are on Holding but not saved in the backup, so restoring loses them: ${missing.join(', ')}. `
    + 'Add them to FIELDS in web/src/lib/backup.ts, or to DERIVED in this test if they really can be recomputed.');
});

test('the backup saves nothing that is not on a holding', () => {
  const real = new Set(holdingFields());
  const strays = backupFields().filter((f) => !real.has(f));
  assert.deepEqual(strays, [], `FIELDS names fields Holding does not have: ${strays.join(', ')}`);
});
