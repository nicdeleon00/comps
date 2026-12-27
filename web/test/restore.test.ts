import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBackup, looksLikeBackup } from '../src/lib/restore.ts';

const file = (extra: object = {}) => JSON.stringify({
  exportedAt: '2026-12-27T08:00:00.000Z', cards: 4, lines: 3,
  holdings: [
    { id: 'a', cardId: 'tcg:89162', name: 'Shining Celebi', setName: 'Neo Destiny', number: '106/105',
      variant: 'unlimitedHolofoil', grader: null, grade: null, condition: 'LP', quantity: 2,
      costBasis: 300, acquiredAt: '2026-01-05', notes: 'from Nic', binderId: 'bind_x' },
    { id: 'b', cardId: 'tcg:87428', name: 'Chinese Umbreon', setName: 'Neo Discovery', number: '13/75',
      variant: 'holofoil', grader: null, grade: null, condition: 'NM', quantity: 1,
      language: 'zh', customValue: 88.5, binderId: null },
    { id: 'c', cardId: 'tcg:85669', name: 'Charizard', setName: 'Base', number: '4/102', variant: 'normal',
      grader: 'PSA', grade: '9', condition: 'NM', quantity: 1, binderId: 'gone_binder' },
  ],
  binders: [
    { id: 'bind_x', name: 'Shinies', createdAt: 1, order: 0 },
    { id: 'bind_unused', name: 'Emptied and deleted', createdAt: 2, order: 1 },
  ],
  mainBinderName: 'Everything else',
  ...extra,
});

test('a backup comes back as rows the importer can match exactly', () => {
  const r = readBackup(file());
  assert.ok(!('error' in r));
  assert.equal(r.rows.length, 3);
  assert.equal(r.cards, 4);                       // quantities, not lines

  const [celebi, umbreon, zard] = r.rows;
  // The Comps ID is what the matcher reads first, so a restore never depends on the name.
  assert.equal(celebi.id, 'tcg:89162');
  assert.equal(celebi.quantity, 2);
  assert.equal(celebi.paid, 300);
  assert.equal(celebi.condition, 'LP');
  assert.equal(celebi.notes, 'from Nic');
  assert.equal(celebi.binderId, 'bind_x');
  // The two things the old backup dropped entirely.
  assert.equal(umbreon.language, 'zh');
  assert.equal(umbreon.myValue, 88.5);
  assert.equal(zard.grader, 'PSA');
  assert.equal(zard.grade, '9');
});

test('only binders a card is actually in come back', () => {
  const r = readBackup(file());
  assert.ok(!('error' in r));
  // 'bind_unused' was emptied and deleted before the backup; restoring must not resurrect it.
  assert.deepEqual(r.binders.map((b) => b.id), ['bind_x']);
  assert.equal(r.binders[0].name, 'Shinies');
  assert.equal(r.mainBinderName, 'Everything else');
  // A card pointing at a binder the file doesn't describe still imports; it just counts as Main.
  assert.equal(r.rows[2].binderId, 'gone_binder');
});

test('files that are not a backup say so rather than failing as a CSV', () => {
  assert.equal(looksLikeBackup('Name,Set\nPikachu,Base'), false);
  assert.equal(looksLikeBackup('{"holdings":[]}'), true);
  assert.equal(looksLikeBackup('{ not json'), false);
  assert.equal(looksLikeBackup('[1,2,3]'), false);

  assert.ok('error' in readBackup('{ not json'));
  assert.ok('error' in readBackup('{"cards":3}'));          // JSON, but not ours
  assert.ok('error' in readBackup('{"holdings":[]}'));      // ours, but empty
});

test('an older backup, missing the newer fields, still restores', () => {
  const old = JSON.stringify({ holdings: [{ cardId: 'tcg:1', name: 'Pikachu', quantity: 3 }] });
  const r = readBackup(old);
  assert.ok(!('error' in r));
  assert.equal(r.rows[0].quantity, 3);
  assert.equal(r.rows[0].language, 'en');     // absent means English, not unreadable
  assert.equal(r.rows[0].condition, 'NM');
  assert.equal(r.rows[0].binderId, null);
  assert.deepEqual(r.binders, []);
});

test('nonsense in a hand-edited file does not become a card', () => {
  const bad = JSON.stringify({ holdings: [
    null, 'nope', { quantity: 5 },                       // no id and no name: not a card
    { cardId: 'tcg:7', name: 'Real', quantity: -4 },     // quantity is clamped, never negative
    { cardId: 'tcg:8', name: 'Huge', quantity: 1e9 },
  ] });
  const r = readBackup(bad);
  assert.ok(!('error' in r));
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].quantity, 1);
  assert.equal(r.rows[1].quantity, 999);
});
