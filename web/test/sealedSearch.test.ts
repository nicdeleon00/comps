import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchSealed } from '../src/lib/sealedSearch.ts';
import { indexCatalog, indexSealed, matchRow, type FileRow } from '../src/lib/csvImport.ts';

const sets: Record<string, [string]> = { 1: ['Surging Sparks'] };
const items: [number, string, string, string, number | null][] = [
  [10, 'Surging Sparks Elite Trainer Box', 'Elite Trainer Box', '1', 130],
  [11, 'Surging Sparks Booster Box', 'Booster Box', '1', 300],
];
const row: FileRow = { line: '', name: '', set: '', number: '', printing: '', condition: 'LP', conditionRead: false, grader: null, grade: null, quantity: 1, paid: null, date: null, language: 'en', myValue: null, notes: null, id: null };

test('search understands etb and bb', () => {
  assert.deepEqual(searchSealed(items, ['surging', 'etb'], sets).map((i) => i[0]), [10]);
  assert.deepEqual(searchSealed(items, ['bb'], sets).map((i) => i[0]), [11]);
  assert.deepEqual(searchSealed(items, ['surging', 'sparks'], sets).map((i) => i[0]), [11, 10]);
  assert.deepEqual(searchSealed(items, [], sets), []);
});

test('a sealed row matches by product id or exact name, never a card row', () => {
  const en = indexCatalog({ cards: [], sets });
  const sealed = indexSealed(items, sets);
  const byId = matchRow({ ...row, id: 'tcg:10', name: 'whatever' }, en, undefined, sealed);
  assert.deepEqual([byId.cardId, byId.variant, byId.status, byId.row.condition], ['tcg:10', 'sealed', 'ready', 'NM']);
  assert.equal(matchRow({ ...row, name: 'surging sparks booster box' }, en, undefined, sealed).cardId, 'tcg:11');
  assert.equal(matchRow({ ...row, name: 'Surging Sparks Booster Box', number: '5' }, en, undefined, sealed).status, 'missing', 'a row with a card number is a card');
  assert.equal(matchRow({ ...row, name: 'Booster Box' }, en, undefined, sealed).status, 'missing', 'part of a name is not enough');
});
