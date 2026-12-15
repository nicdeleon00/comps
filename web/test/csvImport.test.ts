import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compsCsv } from '../src/lib/csv.ts';
import { readImport, indexCatalog, matchRow, IMPORT_ERRORS, type Catalog } from '../src/lib/csvImport.ts';

const cat: Catalog = {
  sets: { '1': ['Obsidian Flames'], '2': ['Scarlet & Violet 151'], '3': ['Jumbo Cards'] },
  cards: [
    [512345, 'Charizard ex', '1', '125', '197', 'Double Rare', [['holofoil']]],
    [500001, 'Pikachu', '2', '025', '165', 'Common', [['normal'], ['reverseHolofoil']]],
    [500002, 'Pikachu', '1', '062', '197', 'Common', [['normal'], ['reverseHolofoil']]],
    [500003, 'Mew ex', '2', '151', '165', 'Double Rare', [['holofoil']]],
  ],
};
const ix = indexCatalog(cat);

test('a Comps CSV we export imports back to the same cards', () => {
  const h: any = { id: 'a', cardId: 'tcg:500001', name: 'Pikachu', setName: 'Scarlet & Violet 151', number: '025', variant: 'reverseHolofoil', variantResolved: 'reverseHolofoil',
    grader: null, grade: null, condition: 'LP', quantity: 3, costBasis: 1.5, acquiredAt: '2026-11-03', notes: '=HYPERLINK("http://x","y")', createdAt: 0, updatedAt: 0,
    value: 2, total: 6, basis: 'LP', change7d: null, language: null, customValue: 4 };
  const g: any = { ...h, id: 'b', cardId: 'tcg:512345', name: 'Charizard ex', setName: 'Obsidian Flames', number: '125', variant: 'holofoil', variantResolved: 'holofoil', grader: 'PSA', grade: '10', condition: 'NM', quantity: 1, notes: null, customValue: null };
  const csv = compsCsv([h, g], new Map([['tcg:500001', '165'], ['tcg:512345', '197']]));
  assert.ok(csv.includes('025/165'), 'number as printed');
  assert.ok(csv.includes('Reverse Holo'), 'printing as the website names it');
  const read = readImport(csv);
  assert.ok('rows' in read);
  assert.equal(read.format, 'comps');
  const [a, b] = read.rows.map((r) => matchRow(r, ix));
  assert.deepEqual([a.status, a.cardId, a.variant, a.row.condition, a.row.quantity, a.row.paid, a.row.myValue, a.row.notes, a.row.date],
    ['ready', 'tcg:500001', 'reverseHolofoil', 'LP', 3, 1.5, 4, '=HYPERLINK("http://x","y")', '2026-11-03']);
  assert.deepEqual([b.status, b.cardId, b.row.grader, b.row.grade], ['ready', 'tcg:512345', 'PSA', '10']);
});

test('ids are checked; set + number is next, then looser matches need a check', () => {
  const csv = [
    'Comps ID,Name,Set,Number,Printing,Quantity',
    'tcg:999999,Mew ex,Scarlet & Violet 151,151/165,Holofoil,1', // not in the catalog: falls back to set + number
    'tcg:1 OR 1=1,Pikachu,Obsidian Flames,62,,1', // malformed id: ignored
    ',Pikachu,,025,,1', // name + number: check
    ',Charizard ex,,,,1', // unique name: check
    ',Pikachu,,,,1', // two Pikachus: not found
    ',Mew ex,Scarlet & Violet 151,151,Gold Foil,1', // printing it doesn't have: regular, flagged
  ].join('\n');
  const read = readImport(csv);
  assert.ok('rows' in read);
  const m = read.rows.map((r) => matchRow(r, ix));
  assert.deepEqual(m.map((x) => [x.status, x.cardId]), [
    ['ready', 'tcg:500003'], ['ready', 'tcg:500002'], ['check', 'tcg:500001'], ['check', 'tcg:512345'], ['missing', null], ['ready', 'tcg:500003'],
  ]);
  assert.ok(m[5].reasons[0].startsWith('No Gold Foil printing'));
});

test('TCGplayer and Collectr style files; other apps prices are never read', () => {
  const tcg = readImport('Product ID,Product Name,Set Name,Number,Printing,Condition,Language,Total Quantity,TCG Market Price\n512345,Charizard ex,Obsidian Flames,125/197,Holofoil,Lightly Played,English,2,99.99\n');
  assert.ok('rows' in tcg);
  assert.equal(tcg.format, 'tcgplayer');
  const t = matchRow(tcg.rows[0], ix);
  assert.deepEqual([t.status, t.cardId, t.row.condition, t.row.quantity, t.row.paid], ['ready', 'tcg:512345', 'LP', 2, null]);
  const col = readImport('Portfolio Name,Product Name,Set,Card Number,Variance,Grade,Card Condition,Quantity,Average Cost Paid,Market Price,Price Override,Notes\nMain,Pikachu,Obsidian Flames,062/197,Reverse Holofoil,Ungraded,Near Mint,1,$2.00,$5.00,,\nMain,Mew ex,Scarlet & Violet 151,151/165,Holofoil,PSA 10,,1,40,90,120,slab\n');
  assert.ok('rows' in col);
  assert.equal(col.format, 'collectr');
  const [p, mew] = col.rows.map((r) => matchRow(r, ix));
  assert.deepEqual([p.status, p.cardId, p.variant, p.row.paid], ['ready', 'tcg:500002', 'reverseHolofoil', 2]);
  assert.deepEqual([mew.row.grader, mew.row.grade, mew.row.myValue, mew.row.paid], ['PSA', '10', 120, 40]);
});

test('rows we can not add, and files we can not read', () => {
  const read = readImport('Name,Language,Quantity,Condition\nPikachu,Korean,1,NM\nMew ex,English,lots,NM\nCharizard ex,English,1,Mint-ish\n');
  assert.ok('rows' in read);
  const [ko, qty, cond] = read.rows.map((r) => matchRow(r, ix));
  assert.deepEqual([ko.status, ko.reasons[0]], ['missing', 'Language not supported yet']);
  assert.deepEqual([qty.status, qty.reasons[0]], ['missing', 'Quantity not read']);
  assert.ok(cond.reasons.includes('Condition not read, set to NM'));
  assert.deepEqual(readImport('Price,Qty\n1,2\n'), { error: IMPORT_ERRORS.noName });
  assert.deepEqual(readImport('Name,Set\n'), { error: IMPORT_ERRORS.empty });
  assert.deepEqual(readImport('x'.repeat(5 * 1024 * 1024 + 1)), { error: IMPORT_ERRORS.tooBig });
});
