#!/usr/bin/env node
// Applies supabase/schema.sql to the live database through Supabase's Management API.
//
//   node scripts/apply-schema.mjs            back up, apply, record (only if schema.sql changed)
//   node scripts/apply-schema.mjs --check    say whether the live database is behind; change nothing
//   node scripts/apply-schema.mjs --force    apply even if this version was already applied
//
// The access token is injected by the session's network proxy (never stored in the repo).
// Before applying, every table in `public` is copied into the private `comps_backup` schema,
// which the website and app can't reach. The newest 3 backups are kept.
// schema.sql runs inside one transaction, so a failure changes nothing.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Node's fetch ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY is set, and the token lives in the proxy.
if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) {
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], {
    stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1' } });
  process.exit(r.status ?? 1);
}
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const REF = process.env.SUPABASE_PROJECT_REF || 'cvgxslqcwsjltpvypsli';
const KEEP = 3;
const MAX_DAYS = 14;
const args = new Set(process.argv.slice(2));
const root = fileURLToPath(new URL('..', import.meta.url));
const sql = readFileSync(root + 'supabase/schema.sql', 'utf8');
const hash = createHash('sha256').update(sql).digest('hex').slice(0, 16);

// Refuse destructive statements unless the line is marked "-- allow-destructive: <why>"
// (Security must approve every marker in review).
const DESTRUCTIVE = /\b(truncate|drop\s+(table|schema|column)|delete\s+from|alter\s+table\s+\S+\s+drop)\b/i;
const risky = sql.split('\n').map((l, i) => [i + 1, l])
  .filter(([, l]) => DESTRUCTIVE.test(l.replace(/--.*$/, '')) && !/--\s*allow-destructive\b/.test(l));
if (risky.length) {
  console.error('Refusing: schema.sql has destructive lines without an "-- allow-destructive: <why>" marker:\n'
    + risky.map(([n, l]) => `  line ${n}: ${l.trim()}`).join('\n'));
  process.exit(3);
}

async function query(q) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }, // the proxy adds the token
    body: JSON.stringify({ query: q }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 2000)}`);
  return text ? JSON.parse(text) : [];
}

/**
 * Keeps at most KEEP backups, and none older than MAX_DAYS: backups hold users' cards, so a deleted
 * account's rows mustn't linger in them for months (SECURITY.md A3). Stamps are UTC YYYYMMDDHHMM.
 */
async function pruneBackups() {
  const cutoff = new Date(Date.now() - MAX_DAYS * 86_400_000).toISOString().replace(/[-:T]/g, '').slice(0, 12);
  const names = (await query(`select tablename from pg_tables where schemaname = 'comps_backup' and tablename ~ '__[0-9]{12}$'`)).map(r => r.tablename);
  const stamps = [...new Set(names.map(n => n.split('__').pop()))].sort().reverse();
  const old = stamps.filter((st, i) => i >= KEEP || st < cutoff);
  if (!old.length) return;
  await query(names.filter(n => old.includes(n.split('__').pop())).map(n => `drop table comps_backup."${n}";`).join('\n'));
  console.log(`Removed ${old.length} older backup(s).`);
}

await query(`
  create schema if not exists comps_backup;
  revoke all on schema comps_backup from public, anon, authenticated;
  create table if not exists comps_backup.schema_applied (
    hash text primary key, applied_at timestamptz not null default now(), backup text);
  revoke all on all tables in schema comps_backup from public, anon, authenticated;`);

const [done] = await query(`select hash, applied_at from comps_backup.schema_applied where hash = '${hash}'`);
if (args.has('--check')) {
  console.log(done ? `Live database is up to date (schema ${hash}, applied ${done.applied_at}).`
                   : `Live database is BEHIND: schema ${hash} has not been applied.`);
  process.exit(0);
}
if (done && !args.has('--force')) {
  await pruneBackups();
  console.log(`Nothing to do: schema ${hash} was applied ${done.applied_at}.`);
  process.exit(0);
}

// 1. Back up every table in public, if there's room (the free plan allows 500 MB).
const [{ mb }] = await query(`select (pg_database_size(current_database()) / 1048576)::int mb`);
const [{ pub }] = await query(`select coalesce(sum(pg_total_relation_size(format('public.%I', tablename)::regclass)) / 1048576, 0)::int pub from pg_tables where schemaname = 'public'`);
if (mb + pub > 350) {
  console.error(`Refusing: the database is ${mb} MB and a backup adds about ${pub} MB, which gets too close to the free 500 MB limit. Free up space first (fewer kept backups or old rows).`);
  process.exit(4);
}
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12); // YYYYMMDDHHMM
const tables = (await query(`select tablename from pg_tables where schemaname = 'public' order by 1`)).map(r => r.tablename);
const copies = tables.map(t => `create table comps_backup."${t}__${stamp}" as table public."${t}";`).join('\n');
await query(`begin;\n${copies}\nrevoke all on all tables in schema comps_backup from public, anon, authenticated;\ncommit;`);
const counts = await query(tables.map(t => `select '${t}' t, count(*)::int n from comps_backup."${t}__${stamp}"`).join(' union all '));
console.log(`Backed up ${tables.length} tables as *__${stamp}: ` + counts.map(c => `${c.t} ${c.n}`).join(', '));

// 2. Apply schema.sql in one transaction.
try {
  await query(`begin;\n${sql}\ncommit;`);
} catch (e) {
  console.error(`schema.sql FAILED and was rolled back; the live database is unchanged.\n${e.message}`);
  process.exit(1);
}
await query(`insert into comps_backup.schema_applied (hash, backup) values ('${hash}', '${stamp}')
             on conflict (hash) do update set applied_at = now(), backup = excluded.backup`);
console.log(`Applied schema ${hash}.`);

// 3. Check nothing was lost, then keep only the newest backups.
const after = await query(counts.map(c => `select '${c.t}' t, count(*)::int n from public."${c.t}"`).join(' union all '));
const lost = after.filter(a => a.n < (counts.find(c => c.t === a.t)?.n ?? 0));
if (lost.length) {
  console.error('WARNING: fewer rows after applying than in the backup: ' + lost.map(l => l.t).join(', '));
  process.exit(2);
}
await pruneBackups();
console.log('Row counts are the same or higher in every table. Done.');
