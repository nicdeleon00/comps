// Open TCG API (openapi.tcgtracking.com): free, no key. The only price source and the catalog:
// sets, cards (same TCGplayer product ids as before, so holdings and share links keep matching),
// raw prices per printing (/pricing), prices per condition (/skus: NM, LP, MP, HP, DMG) and sealed
// products. Graded prices do not exist here, so none are stored. We never work a condition price
// out of Near Mint.
//
// Polite: one request per set and endpoint, If-None-Match caching, one request at a time, a time cap,
// and a failure here never fails the refresh.

import { upsertQuotes, upsertCards } from '../store.js';
import { variantKey, mapProduct, mapPricing, prepareSets, productImage } from './catalog.js';
import { sealedType, isSealedAccessory } from '../sealed.js';
import { safeJSON, log, sleep } from '../lib/util.js';
import { UA } from '../lib/http.js';

const BASE = process.env.TCGTRACKING_BASE ?? 'https://openapi.tcgtracking.com/v1';
const POKEMON = 3;
export const SOURCE = 'tcgtracking';
const MAX_VARIANT = 40;
const MAX_ETAG = 200;
const PLAYED = ['LP', 'MP', 'HP', 'DMG'];

// No price ceiling: a sealed vintage box or a grail card really can cost six figures.
const price = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);

/**
 * The key a printing is stored under, chosen by the API's stable variant id (`vid`, the same number in
 * every set: 1 Normal, 3 Holofoil, 4 Reverse Holofoil). Once an id has a key, that key is kept, so a
 * printing renamed on their side can't orphan a card's history. `var` is the name a person reads and
 * `var_a` ("N", "H", "RH") is the compact fallback for a row that has no `var`.
 * `ids` (vid -> key) and `names` (name -> key) are updated as new printings turn up.
 */
export function variantFromSku(r, ids, names) {
  const vid = Number.isInteger(r?.vid) ? r.vid : null;
  const name = typeof r?.var === 'string' && r.var ? r.var : null;
  const known = (vid != null && ids?.get(vid)) || (name && names?.get(name)) || null;
  const key = known ?? (name || r?.var_a ? variantKey(name ?? r.var_a) : null);
  if (!key || key.length > MAX_VARIANT) return null;
  if (vid != null) ids?.set(vid, key);
  if (name) names?.set(name, key);
  return key;
}

/**
 * One /skus answer to per-product, per-printing condition prices:
 * Map<"productId|variant", { LP?, MP?, HP?, DMG? }>. Only English rows with a real market price count.
 */
export function conditionsFromSkus(body, ids = new Map(), names = new Map()) {
  const out = new Map();
  for (const [pid, skus] of Object.entries(body?.products ?? {})) {
    for (const r of Object.values(skus ?? {})) {
      if (!r || (r.lng && r.lng !== 'EN')) continue;
      // Every row teaches us its printing's key, so Near Mint rows count even though their price comes from /pricing.
      const vk = variantFromSku(r, ids, names);
      if (!vk || !PLAYED.includes(r.cnd)) continue;
      const p = price(r.mkt);
      if (p == null) continue;
      const key = `${pid}|${vk}`;
      (out.get(key) ?? out.set(key, {}).get(key))[r.cnd] = p;
    }
  }
  return out;
}

// Only a TCGplayer product picture is kept, rebuilt from the product id (the card-image host check).
const sealedImage = (p) => {
  const m = /\/product\/(\d+)_\d+w\.jpg$/.exec(String(p?.image_url ?? ''));
  return m ? productImage(m[1]) : null;
};

/** Sealed products with a real market price: [{ id, name, market, low, image }]. `sealed` is /sealed, `pricing` is /pricing. */
export function sealedFrom(sealed, pricing) {
  const out = [];
  for (const p of sealed?.products ?? []) {
    const subs = pricing?.prices?.[p.id]?.tcg;
    if (!subs || Array.isArray(subs)) continue;
    const best = Object.values(subs).find((s) => price(s?.market) != null);
    if (!best) continue;
    out.push({ id: p.id, name: String(p.name ?? '').slice(0, 200), market: price(best.market), low: price(best.low), image: sealedImage(p) });
  }
  return out;
}

/** Played-condition prices for one printing (kept as a function so callers have one place to read them). */
export function mergeCond(tracking) {
  const out = {};
  for (const k of PLAYED) {
    const v = tracking?.[k];
    if (Number.isFinite(v) && v > 0) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

const etagKey = (url) => `_tcgtrackingEtag:${url.slice(BASE.length)}`;
const VARIANT_IDS = '_tcgtrackingVariantIds';

/** The learned printing keys: by the API's stable `vid`, and by printing name for /pricing. */
function readVariantIds(db) {
  const v = safeJSON(db.get(`SELECT value FROM settings WHERE key = ?`, VARIANT_IDS)?.value, null);
  return { ids: new Map(Object.entries(v?.ids ?? {}).map(([k, x]) => [Number(k), x])), names: new Map(Object.entries(v?.names ?? {})) };
}

function writeVariantIds(db, { ids, names }) {
  db.run(`INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    VARIANT_IDS, JSON.stringify({ ids: Object.fromEntries(ids), names: Object.fromEntries(names) }));
}

async function get(db, url, fetchImpl, withEtag) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  const prev = withEtag ? safeJSON(db.get(`SELECT value FROM settings WHERE key = ?`, etagKey(url))?.value, null) : null;
  if (prev?.etag) headers['If-None-Match'] = prev.etag;
  const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (res.status === 304) return { unchanged: true };
  if (!res.ok) throw new Error(`${res.status} for ${url.slice(BASE.length)}`);
  const text = await res.text();
  const body = JSON.parse(text);
  const etag = res.headers.get('etag');
  if (withEtag && typeof etag === 'string' && etag.length > 0 && etag.length <= MAX_ETAG) db.run(`INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, etagKey(url), JSON.stringify({ etag }));
  return { body };
}

/** Counts printings with played-condition prices. */
export function coverage(db) {
  const seen = new Set();
  for (const q of db.all(`SELECT card_id, variant, data FROM quotes WHERE source = '${SOURCE}' AND data LIKE '%"cond"%'`)) {
    const d = safeJSON(q.data, {});
    if (PLAYED.some((k) => Number.isFinite(d.cond?.[k]))) seen.add(`${q.card_id}|${q.variant}`);
  }
  return seen.size;
}

/** One refresh: catalog, prices, conditions and sealed products. Never throws. Returns prices stored. */
export async function refreshTcgtracking(db, settings, progress = () => {}, { fetchImpl = fetch, now = Date.now(), maxMs = 20 * 60_000, pause = 250, clock = Date.now } = {}) {
  const started = clock();
  const before = coverage(db);
  let priced = 0;
  let conds = 0;
  let cardsTotal = 0;
  let asked = 0;
  let unchanged = 0;
  try {
    const all = await get(db, `${BASE}/${POKEMON}/sets`, fetchImpl, false);
    const list = prepareSets((all.body?.sets ?? []).filter((s) => Number.isInteger(s?.id) && (s.product_count > 0 || s.sku_count > 0)));
    if (!list.length) throw new Error('no sets listed');
    const prev = new Map(db.all('SELECT id, modified, cards FROM sets').map((r) => [r.id, r]));
    const variants = readVariantIds(db);
    // Newest changes first, so a time cap drops the least useful work.
    list.sort((a, b) => String(b.pricing_modified ?? '').localeCompare(String(a.pricing_modified ?? '')));
    for (const [i, s] of list.entries()) {
      if (clock() - started > maxMs) { log.info(`tcgtracking: stopping after ${Math.round(maxMs / 60_000)} minutes; the rest go next run`); break; }
      asked++;
      const id = String(s.id);
      try {
        // Cards: only when the set's product list changed (or we have none yet).
        const old = prev.get(id);
        if (!old || old.modified !== s.products_modified || !old.cards) {
          const { body } = await get(db, `${BASE}/${POKEMON}/sets/${s.id}/cards`, fetchImpl, true);
          if (body) {
            const cards = (body.products ?? []).map((p) => mapProduct(p, s)).filter(Boolean);
            upsertCards(db, cards);
            cardsTotal += cards.length;
            db.run(`INSERT INTO sets (id, name, code, series, released, supplemental, modified, cards) VALUES (?,?,?,?,?,?,?,?)
              ON CONFLICT(id) DO UPDATE SET name=excluded.name, code=excluded.code, series=excluded.series, released=excluded.released,
                supplemental=excluded.supplemental, modified=excluded.modified, cards=excluded.cards`,
              id, s.cleanName, s.abbreviation || null, s.series, s.released, s.is_supplemental ? 1 : 0, s.products_modified ?? null, cards.length);
          }
        }
        const known = new Set(db.all(`SELECT id FROM cards WHERE group_id = ?`, id).map((r) => r.id));
        // Raw prices (and sealed prices, which come in the same answer).
        const pr = await get(db, `${BASE}/${POKEMON}/sets/${s.id}/pricing`, fetchImpl, true);
        if (pr.unchanged) unchanged++;
        else {
          // Prices per condition first: /skus carries the stable printing ids, so both endpoints
          // then agree on the key a printing is stored under.
          const sk = await get(db, `${BASE}/${POKEMON}/sets/${s.id}/skus`, fetchImpl, true);
          if (sk.body) {
            const rows = [];
            for (const [key, cond] of conditionsFromSkus(sk.body, variants.ids, variants.names)) {
              const [pid, variant] = key.split('|');
              if (!known.has(`tcg:${pid}`)) continue;
              rows.push({ cardId: `tcg:${pid}`, variant, source: SOURCE, currency: 'USD', data: { cond, fetchedAt: now }, updatedAt: now });
            }
            conds += upsertQuotes(db, rows);
          }
          priced += upsertQuotes(db, mapPricing(pr.body, known, variants.names).map((q) => ({ ...q, updatedAt: now })));
          await refreshSealed(db, s, pr.body, fetchImpl, now);
        }
      } catch (e) {
        log.warn(`tcgtracking: set ${s.id}: ${e.message}`);
      }
      progress(i + 1, list.length);
      if (pause) await sleep(pause);
    }
    writeVariantIds(db, variants);
  } catch (e) {
    log.warn(`tcgtracking: skipped (${e.message})`);
    return 0;
  }
  log.info(`tcgtracking: ${asked} sets asked (${unchanged} prices unchanged), ${cardsTotal} cards updated, ${priced} prices, ${conds} printings with conditions · cards with LP/MP/HP/DMG prices: ${before} before, ${coverage(db)} after`);
  return priced;
}

/** Stores a set's sealed products (needs /sealed once, then keeps them current from /pricing). */
async function refreshSealed(db, s, pricing, fetchImpl, now) {
  // Prices move far more often than the product list, so every new /pricing answer updates them.
  // A product listed in the answer without a market price loses its old one: never show a stale price as today's.
  db.tx(() => {
    for (const { id } of db.all(`SELECT id FROM sealed WHERE set_id = ?`, String(s.id))) {
      const subs = pricing?.prices?.[id]?.tcg;
      if (!subs) continue;
      const best = Object.values(subs).find((x) => price(x?.market) != null);
      db.run(`UPDATE sealed SET market = ?, low = ?, updated_at = ? WHERE id = ?`, price(best?.market), price(best?.low), now, id);
    }
  });
  if (!db.get(`SELECT 1 x FROM sealed WHERE set_id = ? LIMIT 1`, String(s.id)) || s.products_modified !== db.get(`SELECT value FROM settings WHERE key = ?`, `_sealedAt:${s.id}`)?.value) {
    const { body } = await get(db, `${BASE}/${POKEMON}/sets/${s.id}/sealed`, fetchImpl, true);
    if (body) {
      db.run(`INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, `_sealedAt:${s.id}`, String(s.products_modified ?? ''));
      const items = sealedFrom(body, pricing).filter((p) => !isSealedAccessory(p.name));
      db.tx(() => {
        for (const p of items) {
          db.run(`INSERT INTO sealed (id, name, set_id, type, market, low, image, updated_at) VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET name=excluded.name, set_id=excluded.set_id, type=excluded.type, market=excluded.market, low=excluded.low, image=excluded.image, updated_at=excluded.updated_at`,
            p.id, p.name, String(s.id), sealedType(p.name), p.market, p.low, p.image, now);
        }
      });
    }
  }
}
