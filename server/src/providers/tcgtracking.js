// Open TCG API (openapi.tcgtracking.com): free, no key, TCGplayer-derived prices per condition.
// Its /skus list gives a real market price for each condition (NM, LP, MP, HP, DMG) of each printing,
// so it fills the played-condition prices (LP, MP, HP, DMG). PokemonPriceTracker stays for graded
// prices, and for conditions only where this source has none. We never work a condition price out of Near Mint.
//
// Polite: one request per set, If-None-Match caching, one request at a time, a time cap, and a
// failure here never fails the refresh.

import { upsertQuotes } from '../store.js';
import { variantKey } from './tcgcsv.js';
import { safeJSON, log, sleep } from '../lib/util.js';
import { UA } from '../lib/http.js';

const BASE = process.env.TCGTRACKING_BASE ?? 'https://openapi.tcgtracking.com/v1';
const POKEMON = 3;
export const SOURCE = 'tcgtracking';
const MAX_VARIANT = 40;
const MAX_ETAG = 200;
const PLAYED = ['LP', 'MP', 'HP', 'DMG'];

const price = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);

/**
 * One /skus answer to per-product, per-printing condition prices:
 * Map<"productId|variant", { LP?, MP?, HP?, DMG? }>. Only English rows with a real market price count.
 */
export function conditionsFromSkus(body) {
  const out = new Map();
  for (const [pid, skus] of Object.entries(body?.products ?? {})) {
    for (const r of Object.values(skus ?? {})) {
      if (!r || (r.lng && r.lng !== 'EN') || !PLAYED.includes(r.cnd)) continue;
      const p = price(r.mkt);
      if (p == null || !r.var) continue;
      const vk = variantKey(r.var);
      if (!vk || vk.length > MAX_VARIANT) continue;
      const key = `${pid}|${vk}`;
      (out.get(key) ?? out.set(key, {}).get(key))[r.cnd] = p;
    }
  }
  return out;
}

/** Sealed products with a real market price: [{ id, name, market, low, image }]. `sealed` is /sealed, `pricing` is /pricing. */
export function sealedFrom(sealed, pricing) {
  const out = [];
  for (const p of sealed?.products ?? []) {
    const subs = pricing?.prices?.[p.id]?.tcg;
    if (!subs || Array.isArray(subs)) continue;
    const best = Object.values(subs).find((s) => price(s?.market) != null);
    if (!best) continue;
    out.push({ id: p.id, name: p.name, market: price(best.market), low: price(best.low), image: p.image_url ?? null });
  }
  return out;
}

/** Played-condition prices for one printing: this source first, PokemonPriceTracker only for conditions it lacks. */
export function mergeCond(tracking, ppt) {
  const out = {};
  for (const k of PLAYED) {
    const v = tracking?.[k] ?? ppt?.[k];
    if (Number.isFinite(v) && v > 0) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

const etagKey = (url) => `_tcgtrackingEtag:${url.slice(BASE.length)}`;

async function get(db, url, fetchImpl, withEtag) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  const prev = withEtag ? safeJSON(db.get(`SELECT value FROM settings WHERE key = ?`, etagKey(url))?.value, null) : null;
  if (prev?.etag) headers['If-None-Match'] = prev.etag;
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (res.status === 304) return { unchanged: true };
  if (!res.ok) throw new Error(`${res.status} for ${url.slice(BASE.length)}`);
  const body = await res.json();
  const etag = res.headers.get('etag');
  if (withEtag && typeof etag === 'string' && etag.length > 0 && etag.length <= MAX_ETAG) db.run(`INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, etagKey(url), JSON.stringify({ etag }));
  return { body };
}

/** Counts cards (printings) with played-condition prices from either source. */
export function coverage(db) {
  const seen = new Set();
  for (const q of db.all(`SELECT card_id, variant, data FROM quotes WHERE source IN ('ppt', '${SOURCE}') AND data LIKE '%"cond"%'`)) {
    const d = safeJSON(q.data, {});
    if (PLAYED.some((k) => Number.isFinite(d.cond?.[k]))) seen.add(`${q.card_id}|${q.variant}`);
  }
  return seen.size;
}

/** One refresh: fills played-condition prices. Never throws. Returns printings updated. */
export async function refreshTcgtracking(db, settings, progress = () => {}, { fetchImpl = fetch, now = Date.now(), maxMs = 20 * 60_000, pause = 250, clock = Date.now } = {}) {
  const started = clock();
  const before = coverage(db);
  let updated = 0;
  let asked = 0;
  let unchanged = 0;
  try {
    const sets = await get(db, `${BASE}/${POKEMON}/sets`, fetchImpl, false);
    const mine = new Set(db.all(`SELECT id FROM sets WHERE cards > 0`).map((s) => String(s.id)));
    const list = (sets.body?.sets ?? []).filter((s) => mine.has(String(s.id)) && s.sku_count > 0);
    // Newest changes first, so a time cap drops the least useful work.
    list.sort((a, b) => String(b.skus_modified ?? '').localeCompare(String(a.skus_modified ?? '')));
    for (const [i, s] of list.entries()) {
      if (clock() - started > maxMs) { log.info(`tcgtracking: stopping after ${Math.round(maxMs / 60_000)} minutes; the rest go next run`); break; }
      asked++;
      try {
        const { body, unchanged: same } = await get(db, `${BASE}/${POKEMON}/sets/${s.id}/skus`, fetchImpl, true);
        if (same) unchanged++;
        else {
          const known = new Set(db.all(`SELECT id FROM cards WHERE group_id = ?`, String(s.id)).map((r) => r.id));
          const rows = [];
          for (const [key, cond] of conditionsFromSkus(body)) {
            const [pid, variant] = key.split('|');
            if (!known.has(`tcg:${pid}`)) continue;
            rows.push({ cardId: `tcg:${pid}`, variant, source: SOURCE, currency: 'USD', data: { cond, fetchedAt: now }, updatedAt: now });
          }
          updated += upsertQuotes(db, rows);
        }
      } catch (e) {
        log.warn(`tcgtracking: set ${s.id}: ${e.message}`);
      }
      progress(i + 1, list.length);
      if (pause) await sleep(pause);
    }
  } catch (e) {
    log.warn(`tcgtracking: skipped (${e.message})`);
    return 0;
  }
  log.info(`tcgtracking: ${asked} sets asked (${unchanged} unchanged), ${updated} printings updated · cards with LP/MP/HP/DMG prices: ${before} before, ${coverage(db)} after`);
  return updated;
}
