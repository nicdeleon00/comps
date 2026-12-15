import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compsCsv, parseCsv, unguard, detectFormat, readCondition, readGrade, readMoney, readQuantity, csvCell } from '../src/lib/csv.ts';

test('Comps CSV: safe cells, round trip, and reading other apps files', () => {
  const h: any = { id: '1', cardId: 'tcg:512345', name: '=HYPERLINK("x")', setName: 'Obsidian Flames', number: '125/197', variant: 'reverseHolofoil', grader: null, grade: null,
    condition: 'LP', quantity: 2, costBasis: 41.5, acquiredAt: '2026-11-03', notes: 'pulled, at "league"\nline 2', createdAt: 0, updatedAt: 0, value: 38.2, total: 76.4, basis: 'raw', change7d: null, variantResolved: 'reverseHolofoil', language: null, customValue: null };
  const csv = compsCsv([h]);
  const rows = parseCsv(csv);
  const head = rows[0], r = rows[1];
  const get = (k: string) => unguard(r[head.indexOf(k)]);
  const ok = (c: boolean, m: string) => assert.ok(c, m);
  ok(csv.startsWith('﻿'), 'BOM');
  ok(r[0].startsWith("'="), 'formula guarded in file');
  ok(get('Name') === h.name, 'name round-trips');
  ok(get('Notes') === h.notes, 'notes with comma, quotes, newline round-trip');
  ok(get('Printing') === 'Reverse Holofoil' && get('Condition') === 'LP' && get('Paid each') === '41.5' && get('Date added') === '2026-11-03' && get('Comps ID') === 'tcg:512345', 'fields');
  ok(detectFormat(head) === 'comps', 'detects comps');
  ok(detectFormat(['Product ID', 'Product Name', 'Set Name', 'Number']) === 'tcgplayer', 'detects tcgplayer');
  ok(detectFormat(['Portfolio Name', 'Product Name', 'Card Number', 'Card Condition']) === 'collectr', 'detects collectr');
  ok(detectFormat(['Card Name', 'Qty']) === 'generic' && detectFormat(['foo']) === null, 'generic / none');
  ok(readCondition('Lightly Played').condition === 'LP' && readCondition('').read === false && readCondition('Poor').condition === 'DMG', 'conditions');
  ok(readGrade('BGS 9.5').grader === 'BGS' && readGrade('BGS 9.5').grade === '9.5' && readGrade('Ungraded').grader === null, 'grades');
  ok(readMoney('$1,234.50') === 1234.5 && readMoney('n/a') === null && readMoney('') === null, 'money');
  ok(readQuantity('2') === 2 && readQuantity('0') === null && readQuantity('1000') === null && readQuantity('1.5') === null, 'quantity');
  ok(csvCell('-5') === "'-5" && csvCell('a,b') === '"a,b"', 'cells');
});
