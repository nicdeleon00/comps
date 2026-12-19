// Japanese Pokémon cards: TCGplayer's "Pokemon Japan" category, through the Open TCG API (category 85).
//
// They go into their own catalog file, data/index-ja.json, in the same shape as index.json, and
// are kept out of the English database tables so Japanese prices never mix into the English
// pages, deals and master sets. The card lists are cached in the database (refetched only when
// TCGplayer changes a set), prices about once a day; if the API is down, the last catalog is used.

import { getJSON } from './lib/http.js';
import { variantKey, prepareSets, seriesFor } from './providers/catalog.js';
import { byPrinting } from './catalogIndex.js';
import { log } from './lib/util.js';

const BASE = process.env.TCGTRACKING_BASE ?? 'https://openapi.tcgtracking.com/v1';
export const JAPAN_CATEGORY = 85;
const PRICES_EVERY = 20 * 3600_000;

/** "SV2a: Pokemon Card 151" -> "Pokemon Card 151"; names without a code stay as they are. */
export function cleanJapaneseSetName(name) {
  return String(name).replace(/^[A-Za-z]{1,4}\d{0,3}[A-Za-z]?\s*:\s*/, '').trim();
}

/** Era from the Japanese set code ("SV2a", "S12a", "SM12a", "M1L"), else from the name and date. */
export function japaneseSeries(code, name, released) {
  const c = String(code || '').toUpperCase();
  if (/^M\d/.test(c) || /^MC|^MBG|^MBD/.test(c)) return 'Mega Evolution';
  if (/^SV/.test(c)) return 'Scarlet & Violet';
  if (/^SM/.test(c)) return 'Sun & Moon';
  if (/^S\d|^SA|^SC|^SI|^SJ|^SK|^SP|^SH/.test(c)) return 'Sword & Shield';
  if (/^XY|^CP/.test(c)) return 'XY';
  if (/^BW|^EBB/.test(c)) return 'Black & White';
  return seriesFor(name, released);
}

/** "Pikachu - 025/165 (Poke Ball Pattern)" -> "Pikachu (Poke Ball Pattern)": the number is shown separately. */
export function cleanJapaneseName(name) {
  return String(name).replace(/\s+-\s+[A-Za-z]*\d+[a-z]?(?:\/[A-Za-z0-9-]+)?(?=\s*(?:\(|\[|$))/, '').replace(/\s+/g, ' ').trim();
}

/** One /cards product to a catalog row ([id, name, set, number, total, rarity]), or null for sealed product. */
export function japaneseCard(p, groupId) {
  if (!p || !Number.isInteger(p.id) || !p.number) return null;
  const [number, total] = String(p.number).split('/').map((s) => s.trim());
  const name = cleanJapaneseName(String(p.name ?? '').slice(0, 200));
  const rarity = p.rarity && p.rarity !== 'None' ? String(p.rarity).slice(0, 60) : null;
  return [p.id, name, String(groupId), number, total || null, rarity];
}

function ensureTable(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS japan_sets (
    id TEXT PRIMARY KEY, modified TEXT, prices_at INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL)`);
}

/** Refreshes the cached Japanese catalog. Never throws: a failure keeps the last catalog. */
export async function refreshJapan(db) {
  ensureTable(db);
  let groups;
  try {
    const list = (await getJSON(`${BASE}/${JAPAN_CATEGORY}/sets`, { timeout: 30_000, retries: 3 })).sets ?? [];
    groups = prepareSets(list.filter((s) => Number.isInteger(s?.id) && s.product_count > 0));
  } catch (err) {
    log.warn(`japan: couldn't list sets (${err.message}); keeping the last catalog`);
    return 0;
  }
  const known = new Map(db.all('SELECT id, modified, prices_at FROM japan_sets').map((r) => [r.id, r]));
  let updated = 0;
  for (const g of groups) {
    const id = String(g.groupId);
    const prev = known.get(id);
    try {
      let data = prev ? JSON.parse(db.get('SELECT data FROM japan_sets WHERE id = ?', id).data) : null;
      if (!data || prev.modified !== g.products_modified) {
        const products = (await getJSON(`${BASE}/${JAPAN_CATEGORY}/sets/${g.groupId}/cards`, { minInterval: 250, timeout: 30_000, retries: 3 })).products ?? [];
        const cards = products.map((p) => japaneseCard(p, g.groupId)).filter(Boolean);
        data = { set: [cleanJapaneseSetName(g.name), g.abbreviation || null, japaneseSeries(g.abbreviation, g.name, g.released), g.released, 0], cards, prices: data?.prices ?? {} };
      }
      let pricesAt = prev?.prices_at ?? 0;
      if (Date.now() - pricesAt > PRICES_EVERY && data.cards.length) {
        const rows = (await getJSON(`${BASE}/${JAPAN_CATEGORY}/sets/${g.groupId}/pricing`, { minInterval: 250, timeout: 30_000, retries: 3 })).prices ?? {};
        const prices = {};
        for (const [pid, row] of Object.entries(rows)) {
          for (const [sub, v] of Object.entries(row?.tcg ?? {})) {
            if (!(v?.market > 0 && v.market <= 100_000)) continue;
            (prices[pid] ??= []).push([variantKey(sub), Math.round(v.market * 100) / 100]);
          }
        }
        data.prices = prices;
        pricesAt = Date.now();
      }
      db.run(`INSERT INTO japan_sets (id, modified, prices_at, data) VALUES (?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET modified = excluded.modified, prices_at = excluded.prices_at, data = excluded.data`,
        id, g.products_modified ?? null, pricesAt, JSON.stringify(data));
      updated++;
    } catch (err) {
      log.warn(`japan ${g.name}: ${err.message}`);
    }
  }
  log.info(`japan: ${groups.length} sets, ${updated} checked`);
  return updated;
}

/** The Japanese catalog file: same shape as index.json, with every set marked Japanese. */
export function buildJapaneseIndex(db) {
  ensureTable(db);
  const sets = {};
  const cards = [];
  for (const r of db.all('SELECT id, data FROM japan_sets')) {
    const data = JSON.parse(r.data);
    let n = 0;
    for (const c of data.cards) {
      // A card with no price yet (a new promo) is still listed, so it can be scanned and added.
      const pv = (data.prices[c[0]] ?? []).map(([variant, raw]) => [variant, raw, null, null, null]);
      pv.sort(byPrinting);
      cards.push([c[0], cleanJapaneseName(c[1]), ...c.slice(2), pv]);
      n++;
    }
    if (n) sets[r.id] = data.set;
  }
  return { v: 1, lang: 'ja', updatedAt: Date.now(), imageBase: 'https://tcgplayer-cdn.tcgplayer.com/product/', sets, cards };
}
