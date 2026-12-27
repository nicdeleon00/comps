// Consolidates every source's quote for a card variant into one fair market
// value (USD), a confidence score, graded values, and short-term change.

import { clamp, day, daysAgo, safeJSON, groupBy } from '../lib/util.js';

/** Pure: one card variant's Open TCG API quote (stored as source 'tcgplayer') -> valuation fields.
 *  The price is the API's market price as given; a market price plus a low ask rates higher than a lone mid. */
export function valuate(quotes) {
  const tp = quotes.find((q) => q.source === 'tcgplayer')?.data;
  const v = tp ? (tp.market ?? tp.mid) : null;
  const raw = v > 0 ? v : null;
  let confidence = 0;
  if (raw) {
    confidence = 0.6 + (tp.market ? 0.25 : 0) + (tp.low > 0 ? 0.1 : 0);
    confidence = clamp(confidence);
  }
  return {
    raw: r2(raw),
    raw_low: r2(tp?.low),
    confidence: Math.round(confidence * 100) / 100,
    sources: raw ? 1 : 0,
    // The Open TCG API has no graded prices, so none are shown.
    g7: null, g8: null, g9: null, g95: null, psa10: null, bgs10: null, cgc10: null, sgc10: null,
    volume: null,
  };
}

const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

/** Rebuilds the valuations table and appends today's history point. */
export function rebuildValuations(db, { historyMinUsd = 0 } = {}) {
  // The Open TCG API is the only price source (it is stored as source 'tcgplayer').
  const quotes = db.all("SELECT card_id, variant, source, currency, data FROM quotes WHERE source = 'tcgplayer'").map((q) => ({ ...q, data: safeJSON(q.data, {}) }));
  const groups = groupBy(quotes, (q) => `${q.card_id}|${q.variant}`);

  const today = day();
  const d7 = daysAgo(7);
  const d30 = daysAgo(30);
  // The day prices switched to the Open TCG API. Older history points came from another source, so a
  // change is only measured against a point from this source: when the real week-ago (or month-ago)
  // point is older than the switch, the first point after the switch is the baseline instead, and
  // `since` says which day that was.
  const switchDay = priceSwitchDay(db, today);
  const firstNew = new Map(db.all(
    `SELECT h.card_id || '|' || h.variant AS k, h.day, h.raw FROM history h
     JOIN (SELECT card_id, variant, MIN(day) d FROM history WHERE day >= ? AND day < ? AND raw > 0 GROUP BY card_id, variant) x
       ON x.card_id = h.card_id AND x.variant = h.variant AND x.d = h.day`, switchDay, today).map((r) => [r.k, r]));
  const pastRows = (d) => new Map(db.all(
    `SELECT h.card_id || '|' || h.variant AS k, h.raw, h.day FROM history h
     JOIN (SELECT card_id, variant, MAX(day) d FROM history WHERE day <= ? GROUP BY card_id, variant) x
       ON x.card_id = h.card_id AND x.variant = h.variant AND x.d = h.day`, d).map((r) => [r.k, r]));
  const base = (rows, key, d) => {
    const r = rows.get(key);
    if (r && r.day >= switchDay) return { raw: r.raw, since: null };
    const f = firstNew.get(key);
    return f?.raw > 0 ? { raw: f.raw, since: f.day > d ? f.day : null } : { raw: null, since: null };
  };
  const rows7 = pastRows(d7);
  const rows30 = pastRows(d30);

  const t = Date.now();
  let n = 0;
  db.tx(() => {
    db.run('DELETE FROM valuations');
    const ins = `INSERT INTO valuations (card_id, variant, raw, raw_low, confidence, sources, g7, g8, g9, g95, psa10, bgs10, cgc10, sgc10, volume, change_7d, change_30d, updated_at, change_7d_since, change_30d_since)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
    const hist = `INSERT INTO history (card_id, variant, day, raw, g9, psa10) VALUES (?,?,?,?,?,?)
      ON CONFLICT(card_id, variant, day) DO UPDATE SET raw = excluded.raw, g9 = excluded.g9, psa10 = excluded.psa10`;
    for (const [key, qs] of groups) {
      const [cardId, variant] = splitKey(key);
      const v = valuate(qs);
      if (v.raw == null) continue;
      const c7 = base(rows7, key, d7);
      const c30 = base(rows30, key, d30);
      const change7 = c7.raw > 0 && v.raw ? v.raw / c7.raw - 1 : null;
      const change30 = c30.raw > 0 && v.raw ? v.raw / c30.raw - 1 : null;
      db.run(ins, cardId, variant, v.raw, v.raw_low, v.confidence, v.sources, v.g7, v.g8, v.g9, v.g95, v.psa10, v.bgs10, v.cgc10, v.sgc10, v.volume,
        r4(change7), r4(change30), t, change7 == null ? null : c7.since, change30 == null ? null : c30.since);
      if ((v.raw ?? 0) >= historyMinUsd) db.run(hist, cardId, variant, today, v.raw, v.g9, v.psa10);
      n++;
    }
    // Sealed products: one real market price a day, under the printing 'sealed'.
    for (const s of db.all('SELECT id, market FROM sealed WHERE market > 0')) db.run(hist, `tcg:${s.id}`, 'sealed', today, s.market, null, null);
  });
  return n;
}

/** The day the price source switched to the Open TCG API: set once, then kept (and exported so the UI can say "since Dec 18"). */
export function priceSwitchDay(db, today = day()) {
  const row = db.get(`SELECT value FROM settings WHERE key = 'priceSwitchDay'`);
  if (row?.value) return row.value;
  db.run(`INSERT INTO settings(key, value) VALUES('priceSwitchDay', ?) ON CONFLICT(key) DO NOTHING`, today);
  return today;
}

const r4 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10000) / 10000);

function splitKey(key) {
  const i = key.lastIndexOf('|');
  return [key.slice(0, i), key.slice(i + 1)];
}

/** Thins old history so it can run for years at a flat size: daily for 120 days, Mondays for two years,
 *  then each month's first Monday, kept for good. (Per variant that is about 120 + 90 + 12 a year, so a
 *  card page's file stays small however long the history gets.) */
export function compactHistory(db, now = Date.now()) {
  let n = db.run(`DELETE FROM history WHERE day < ? AND strftime('%w', day) <> '1'`, daysAgo(120, now)).changes;
  n += db.run(`DELETE FROM history WHERE day < ? AND CAST(strftime('%d', day) AS INTEGER) > 7`, daysAgo(730, now)).changes;
  return n;
}

// Holding value: map a holding's grade/condition to the right price. Every price used here is one
// the source actually published — nothing is scaled or interpolated.

/** Raw conditions from best to worst. The source doesn't price every one of them for every card. */
const WEAR = ['NM', 'LP', 'MP', 'HP', 'DMG'];

/**
 * The published price to use for a copy in `condition`.
 *
 * The source prices whatever it has listings for, so gaps are common: 42% of printings that carry
 * any condition price have no Heavily Played one. Falling back to Near Mint there, as this used to,
 * valued a beaten card at the price of a perfect one — a Shining Celebi in Heavily Played came out
 * at $949.99 with the source's own Moderately Played price sitting at $385.34.
 *
 * So look for the nearest published price, more worn first. A copy is never worth more than one in
 * better condition, so stepping down can only understate, while stepping up overstates. Only when
 * nothing worse is priced do we step up, and then to the closest. The caller gets the condition the
 * price actually belongs to, so the page can say which one it used.
 */
export function conditionPrice(cond, nm) {
  const asked = WEAR.indexOf((cond ?? 'NM').toUpperCase());
  if (asked <= 0) return { price: null, from: null };       // Near Mint, or a condition we don't know
  for (let i = asked; i < WEAR.length; i++) if (nm?.[WEAR[i]] > 0) return { price: nm[WEAR[i]], from: WEAR[i] };
  for (let i = asked - 1; i > 0; i--) if (nm?.[WEAR[i]] > 0) return { price: nm[WEAR[i]], from: WEAR[i] };
  return { price: null, from: null };
}

export function gradeKey(grader, grade) {
  if (!grader || !grade) return null;
  const g = Number(grade);
  const G = String(grader).toUpperCase();
  if (g >= 10) return G === 'BGS' ? 'bgs10' : G === 'CGC' ? 'cgc10' : G === 'SGC' ? 'sgc10' : 'psa10';
  if (g >= 9.5) return 'g95';
  if (g >= 9) return 'g9';
  if (g >= 8) return 'g8';
  if (g >= 7) return 'g7';
  return 'low';
}

/** Unit value for a holding given its variant's valuation row. */
export function holdingValue(h, v) {
  if (!v) return { value: null, basis: null };
  const k = gradeKey(h.grader, h.grade);
  if (k && k !== 'low') {
    const val = v[k] ?? (k.endsWith('10') ? v.psa10 : null);
    if (val) return { value: val, basis: k };
    // Unknown graded value: fall back to raw so the portfolio isn't zeroed.
    return { value: v.raw, basis: 'raw' };
  }
  if (k === 'low') return { value: v.g7 ? Math.min(v.g7, v.raw ?? v.g7) * 0.8 : v.raw, basis: 'raw' };
  const { price, from } = conditionPrice(h.condition, v.cond);
  if (price) return { value: price, basis: from };
  return { value: v.raw ?? null, basis: 'raw' };
}
