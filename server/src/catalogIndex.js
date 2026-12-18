// The compact card catalog the website and the iPhone app use for search,
// scanning, pricing and master sets (published as data/index.json).
//
//   cards: [productId, name, setId, number, total, rarity, [[variant, raw, g9, psa10, change7d, cond?], ...]] (regular printing first;
//          raw is Near Mint; cond, when known, is real prices by condition: { LP, MP, HP, DMG } (never estimated from NM);
//          empty for a card with no price yet, such as a promo that just came out, so it can still be scanned and added)
//   sets:  { setId: [name, code, series, released, reprint (1 = reprint product; the scanner prefers originals)] }

import { reprintGroups } from './engine/printings.js';
import { mergeCond } from './providers/tcgtracking.js';

const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

// The regular printing first (what a card defaults to); 1st Edition always last, after any printing
// not listed here, so it's never the default while another printing exists.
const PRINTING_RANK = { normal: 0, holofoil: 1, unlimitedHolofoil: 2, reverseHolofoil: 3, '1stEditionNormal': 50, '1stEditionHolofoil': 51 };
const rank = (v) => PRINTING_RANK[v] ?? (/^1stEdition/i.test(v) ? 52 : 9);
export const byPrinting = (a, b) => rank(a[0]) - rank(b[0]) || (b[1] ?? 0) - (a[1] ?? 0);

/** Real prices by condition (LP, MP, HP, DMG), by "card|printing": from the Open TCG API. */
export function conditionPrices(db) {
  const by = { tcgtracking: new Map() };
  for (const q of db.all(`SELECT card_id, variant, source, data FROM quotes WHERE source = 'tcgtracking' AND data LIKE '%"cond"%'`)) {
    let d;
    try { d = JSON.parse(q.data); } catch { continue; }
    by[q.source].set(`${q.card_id}|${q.variant}`, d.cond);
  }
  const out = new Map();
  for (const key of by.tcgtracking.keys()) {
    const m = mergeCond(by.tcgtracking.get(key));
    if (!m) continue;
    out.set(key, Object.fromEntries(Object.entries(m).map(([k, v]) => [k, r2(v)])));
  }
  return out;
}

export function buildIndex(db) {
  const reprints = reprintGroups(db);
  const sets = Object.fromEntries(db.all('SELECT * FROM sets WHERE cards > 0').map((s) => [s.id, [s.name, s.code, s.series, s.released, reprints.has(String(s.id)) ? 1 : 0]]));
  const conds = conditionPrices(db);
  const vals = new Map();
  for (const v of db.all(`SELECT card_id, variant, raw, g9, psa10, change_7d FROM valuations WHERE card_id LIKE 'tcg:%'`)) {
    if (!vals.has(v.card_id)) vals.set(v.card_id, []);
    const row = [v.variant, r2(v.raw), r2(v.g9), r2(v.psa10), v.change_7d == null ? null : Math.round(v.change_7d * 1000) / 1000];
    const cond = conds.get(`${v.card_id}|${v.variant}`);
    if (cond) row.push(cond);
    vals.get(v.card_id).push(row);
  }
  const cards = [];
  for (const c of db.all(`SELECT id, name, group_id, number, printed_total, rarity FROM cards WHERE id LIKE 'tcg:%'`)) {
    const pv = vals.get(c.id) ?? [];
    pv.sort(byPrinting);
    cards.push([Number(c.id.slice(4)), c.name, String(c.group_id ?? ''), c.number, c.printed_total, c.rarity, pv]);
  }
  // Changes are measured like for like: when the price source switched less than a week ago, every change7d
  // is really "since changeSince". Absent once a full week of data from the current source exists.
  const sw = db.get(`SELECT value FROM settings WHERE key = 'priceSwitchDay'`)?.value ?? null;
  const changeSince = sw && Date.now() - Date.parse(sw) < 7 * 86400_000 ? sw : undefined;
  return { v: 1, updatedAt: Date.now(), priceSwitchDay: sw ?? undefined, changeSince, imageBase: 'https://tcgplayer-cdn.tcgplayer.com/product/', sets, cards };
}
