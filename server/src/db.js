import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** Every job the server still runs, as step() names them in jobs.js. Any other row is from a job
 *  that was removed, and gets cleared on open. */
export const JOB_NAMES = ['pokemon', 'valuations', 'ebay', 'signals'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  name TEXT NOT NULL,
  set_name TEXT,
  set_code TEXT,
  number TEXT,
  printed_total TEXT,
  rarity TEXT,
  release_date TEXT,
  image TEXT,
  image_large TEXT,
  ext TEXT,
  group_id INTEGER,
  series TEXT,
  base_name TEXT,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS cards_game_number ON cards(game, number);
CREATE INDEX IF NOT EXISTS cards_group ON cards(group_id);
CREATE INDEX IF NOT EXISTS cards_series ON cards(series);

CREATE TABLE IF NOT EXISTS sets (
  id TEXT PRIMARY KEY,
  name TEXT,
  code TEXT,
  series TEXT,
  released TEXT,
  supplemental INTEGER,
  modified TEXT,
  cards INTEGER
);

CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(
  name, set_name, number,
  content = 'cards', content_rowid = 'rowid',
  tokenize = 'unicode61 remove_diacritics 2'
);
CREATE TRIGGER IF NOT EXISTS cards_ai AFTER INSERT ON cards BEGIN
  INSERT INTO cards_fts(rowid, name, set_name, number) VALUES (new.rowid, new.name, new.set_name, new.number);
END;
CREATE TRIGGER IF NOT EXISTS cards_ad AFTER DELETE ON cards BEGIN
  INSERT INTO cards_fts(cards_fts, rowid, name, set_name, number) VALUES ('delete', old.rowid, old.name, old.set_name, old.number);
END;
CREATE TRIGGER IF NOT EXISTS cards_au AFTER UPDATE OF name, set_name, number ON cards
WHEN old.name IS NOT new.name OR old.set_name IS NOT new.set_name OR old.number IS NOT new.number BEGIN
  INSERT INTO cards_fts(cards_fts, rowid, name, set_name, number) VALUES ('delete', old.rowid, old.name, old.set_name, old.number);
  INSERT INTO cards_fts(rowid, name, set_name, number) VALUES (new.rowid, new.name, new.set_name, new.number);
END;

-- Latest quote from each source for a card variant. Values in source currency.
CREATE TABLE IF NOT EXISTS quotes (
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  source TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (card_id, variant, source)
) WITHOUT ROWID;

-- Consolidated current valuation (USD) per card variant.
CREATE TABLE IF NOT EXISTS valuations (
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  raw REAL,
  raw_low REAL,
  confidence REAL,
  sources INTEGER,
  g7 REAL, g8 REAL, g9 REAL, g95 REAL, psa10 REAL, bgs10 REAL, cgc10 REAL, sgc10 REAL,
  volume INTEGER,
  change_7d REAL,
  change_30d REAL,
  updated_at INTEGER,
  change_7d_since TEXT,
  change_30d_since TEXT,
  PRIMARY KEY (card_id, variant)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS valuations_raw ON valuations(raw DESC);

CREATE TABLE IF NOT EXISTS sealed (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  set_id TEXT NOT NULL,
  type TEXT,
  market REAL,
  low REAL,
  image TEXT,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS sealed_set ON sealed(set_id);

CREATE TABLE IF NOT EXISTS history (
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  day TEXT NOT NULL,
  raw REAL, g9 REAL, psa10 REAL,
  PRIMARY KEY (card_id, variant, day)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS signals (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  score REAL NOT NULL,
  price REAL,
  value REAL,
  upside REAL,
  confidence REAL,
  data TEXT,
  computed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS signals_kind_score ON signals(kind, score DESC);
CREATE INDEX IF NOT EXISTS signals_card ON signals(card_id);

CREATE TABLE IF NOT EXISTS spreads (
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  raw REAL, g9 REAL, psa10 REAL,
  multiple REAL, cost REAL, ev REAL, profit REAL, roi REAL, break_even REAL,
  volume INTEGER,
  data TEXT,
  computed_at INTEGER,
  PRIMARY KEY (card_id, variant)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS spreads_profit ON spreads(profit DESC);

CREATE TABLE IF NOT EXISTS listings (
  item_id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  title TEXT,
  price REAL,
  shipping REAL,
  currency TEXT,
  buying TEXT,
  grader TEXT,
  grade TEXT,
  url TEXT,
  image TEXT,
  seller TEXT,
  feedback REAL,
  ends_at TEXT,
  fetched_at INTEGER
);
CREATE INDEX IF NOT EXISTS listings_card ON listings(card_id);

CREATE TABLE IF NOT EXISTS holdings (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  game TEXT,
  name TEXT,
  set_name TEXT,
  number TEXT,
  image TEXT,
  variant TEXT,
  grader TEXT,
  grade TEXT,
  condition TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  cost_basis REAL,
  acquired_at TEXT,
  notes TEXT,
  created_at INTEGER,
  updated_at INTEGER,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS holdings_updated ON holdings(updated_at);

CREATE TABLE IF NOT EXISTS portfolio_history (
  day TEXT PRIMARY KEY,
  value REAL,
  cost REAL,
  count INTEGER
);

CREATE TABLE IF NOT EXISTS watchlist (
  card_id TEXT NOT NULL,
  variant TEXT NOT NULL,
  target REAL,
  created_at INTEGER,
  PRIMARY KEY (card_id, variant)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS gem_rates (
  card_id TEXT PRIMARY KEY,
  p10 REAL, p9 REAL, p8 REAL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS jobs (
  name TEXT PRIMARY KEY,
  status TEXT,
  started_at INTEGER,
  finished_at INTEGER,
  items INTEGER,
  message TEXT
);
`;

export function openDatabase(dataDir) {
  let file = ':memory:';
  if (dataDir !== ':memory:') {
    mkdirSync(dataDir, { recursive: true });
    file = join(dataDir, 'comps.db');
  }
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
    PRAGMA cache_size = -64000;
    PRAGMA busy_timeout = 5000;
  `);
  // The sealed table was rebuilt on a new key (set_id). Its rows are derived from the source on every refresh, so an older copy is dropped.
  if (db.prepare(`PRAGMA table_info(sealed)`).all().some((c) => c.name === 'group_id')) db.exec('DROP TABLE sealed');
  db.exec(SCHEMA);
  // Additive columns for databases made before they existed.
  for (const [table, col, type] of [['valuations', 'change_7d_since', 'TEXT'], ['valuations', 'change_30d_since', 'TEXT']]) {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
  // Open TCG API only: clear what the retired price sources left behind. Cardmarket (via TCGdex) and
  // PriceCharting went when they were dropped; 'ppt' (Pokémon Price Tracker) was retired at the same
  // time but its rows were never cleared, so 2,112 of them sat in the database for another nine days
  // and the card page went on drawing them a source panel of its own — a $15,000 PSA 10 beside a
  // $91.74 market price, under a heading reading `ppt`, from a provider nobody had called since
  // 18 December. They priced nothing (valuate and signals both ask only for 'tcgplayer', and no
  // valuation row carries a graded price), so this removes a display of stale numbers, not a price.
  db.exec(`DELETE FROM quotes WHERE source IN ('cardmarket', 'pricecharting', 'ppt');
    DELETE FROM cards WHERE id LIKE 'pc:%';
    DROP TABLE IF EXISTS links;
    DROP TABLE IF EXISTS tcgdex_map;`);
  // A job that no longer runs kept its last run in the table and in the published status, where it
  // read as a step that still happens. fx, europe, graded, conditions and history went that way.
  db.exec(`DELETE FROM jobs WHERE name NOT IN (${JOB_NAMES.map((n) => `'${n}'`).join(', ')})`);
  return wrap(db);
}

/** Adds a statement cache and a transaction helper around DatabaseSync. */
function wrap(db) {
  const cache = new Map();
  const prep = (sql) => {
    let s = cache.get(sql);
    if (!s) cache.set(sql, (s = db.prepare(sql)));
    return s;
  };
  let depth = 0;
  return {
    raw: db,
    exec: (sql) => db.exec(sql),
    all: (sql, ...p) => prep(sql).all(...p),
    get: (sql, ...p) => prep(sql).get(...p),
    run: (sql, ...p) => prep(sql).run(...p),
    prepare: prep,
    tx(fn) {
      if (depth > 0) return fn();
      depth++;
      db.exec('BEGIN');
      try {
        const r = fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
    close: () => db.close(),
  };
}
