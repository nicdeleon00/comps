import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JOB_NAMES, openDatabase } from '../src/db.js';

/** The names jobs.js actually writes, read straight out of the source. */
function stepNames() {
  const src = readFileSync(new URL('../src/jobs.js', import.meta.url), 'utf8');
  return [...src.matchAll(/\bstep\('([a-z]+)'/g)].map((m) => m[1]);
}

test('JOB_NAMES lists every job the server runs, and nothing else', () => {
  assert.deepEqual([...new Set(stepNames())].sort(), [...JOB_NAMES].sort());
});

test('opening the database clears rows left by jobs that no longer run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'comps-jobs-'));
  try {
    let db = openDatabase(dir);
    for (const name of ['pokemon', 'valuations', 'fx', 'europe', 'graded', 'conditions', 'history']) {
      db.run('INSERT INTO jobs (name, status, finished_at) VALUES (?, ?, ?)', name, 'ok', 1);
    }
    db.close();

    db = openDatabase(dir);
    const left = db.all('SELECT name FROM jobs ORDER BY name').map((r) => r.name);
    assert.deepEqual(left, ['pokemon', 'valuations']);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
