// Consolidates every source's quote for a card variant into one fair market
// value (USD), a confidence score, graded values, and short-term change.

import { median, clamp, day, daysAgo, safeJSON, groupBy } from '../lib/util.js';

// How much we trust each source as an estimate of US raw near-mint value.
const WEIGHTS = { tcgplayer: 1, pricecharting: 0.9, cardmarket: 0.4 };

/** Pure: quotes (for one card variant) + fx -> valuation fields. */
export function valuate(quotes, fx, linkedPc) {
  const by = Object.fromEntries(quotes.map((q) => [q.source, q]));
  const cand = [];
  const tp = by.tcgplayer?.data;
  if (tp) {
    const v = tp.market ?? tp.mid;
    if (v > 0) cand.push({ src: 'tcgplayer', v, w: tp.market ? WEIGHTS.tcgplayer : 0.5 });
  }
  const cm = by.cardmarket?.data;
  const cmv = cm ? cm.trend ?? cm.avgSell : null;
  if (cmv > 0) cand.push({ src: 'cardmarket', v: cmv * fx, w: WEIGHTS.cardmarket });
  const pc = (linkedPc ?? by.pricecharting)?.data;
  if (pc?.ungraded > 0) cand.push({ src: 'pricecharting', v: pc.ungraded, w: WEIGHTS.pricecharting });

  let raw = null;
  let confidence = 0;
  if (cand.length) {
    // Anchor on the US market (TCGplayer, else PriceCharting); other sources only
    // count when they broadly agree, so a mismatched EU printing can't drag it.
    const anchor = cand.find((c) => c.src === 'tcgplayer') ?? cand.find((c) => c.src === 'pricecharting') ?? null;
    const m = anchor ? anchor.v : median(cand.map((c) => c.v));
    const kept = cand.filter((c) => c === anchor || (c.v <= m * 1.5 && c.v >= m * 0.65));
    const W = kept.reduce((s, c) => s + c.w, 0);
    raw = kept.reduce((s, c) => s + c.v * c.w, 0) / W;
    // Confidence: number/quality of agreeing sources and how tightly they agree.
    const spread = kept.length > 1 ? (Math.max(...kept.map((c) => c.v)) - Math.min(...kept.map((c) => c.v))) / raw : 0.3;
    const breadth = clamp(W / 1.8);
    confidence = clamp(0.3 + 0.45 * breadth + 0.25 * (1 - clamp(spread)));
    if (pc?.volume != null) confidence = clamp(confidence * (pc.volume >= 12 ? 1 : 0.75 + pc.volume / 48));
  }

  // Graded prices: only PriceCharting (when connected). The Open TCG API has none, so none are shown otherwise.
  const graded = (k) => pc?.[k] ?? null;
  const out = {
    raw: r2(raw),
    raw_low: r2(tp?.low ?? (cm?.low ? cm.low * fx : null)),
    confidence: Math.round(confidence * 100) / 100,
    sources: cand.length,
    g7: graded('g7'),
    g8: graded('g8'),
    g9: graded('g9'),
    g95: graded('g95'),
    psa10: graded('psa10'),
    bgs10: graded('bgs10'),
    cgc10: graded('cgc10'),
    sgc10: graded('sgc10'),
    volume: pc?.volume ?? null,
    // Cardmarket's rolling averages give a trend even before we have history.
    cm_change_7d: cm?.avg7 && cm?.avg30 ? cm.avg7 / cm.avg30 - 1 : null,
  };
  return out;
}

const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

/** Rebuilds the valuations table and appends today's history point. */
export function rebuildValuations(db, fx, { historyMinUsd = 0 } = {}) {
  const quotes = db.all("SELECT card_id, variant, source, currency, data FROM quotes WHERE source != 'tcgtracking'").map((q) => ({ ...q, data: safeJSON(q.data, {}) }));
  const pcQuotes = new Map(quotes.filter((q) => q.source === 'pricecharting').map((q) => [q.card_id, q]));
  const links = new Map(db.all('SELECT * FROM links').map((l) => [`${l.card_id}|${l.variant}`, l.pc_id]));
  const groups = groupBy(quotes, (q) => `${q.card_id}|${q.variant}`);

  // Ensure linked variants exist even if only PriceCharting knows them.
  for (const [key, pcId] of links) if (!groups.has(key) && pcQuotes.has(pcId)) groups.set(key, []);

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
      const pcId = links.get(key);
      const v = valuate(qs, fx, pcId ? pcQuotes.get(pcId) : null);
      if (v.raw == null && v.psa10 == null) continue;
      const c7 = base(rows7, key, d7);
      const c30 = base(rows30, key, d30);
      const change7 = c7.raw > 0 && v.raw ? v.raw / c7.raw - 1 : null;
      const change30 = c30.raw > 0 && v.raw ? v.raw / c30.raw - 1 : null;
      db.run(ins, cardId, variant, v.raw, v.raw_low, v.confidence, v.sources, v.g7, v.g8, v.g9, v.g95, v.psa10, v.bgs10, v.cgc10, v.sgc10, v.volume,
        r4(change7), r4(change30), t, change7 == null ? null : c7.since, change30 == null ? null : c30.since);
      if ((v.raw ?? 0) >= historyMinUsd || v.psa10) db.run(hist, cardId, variant, today, v.raw, v.g9, v.psa10);
      n++;
    }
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

/** Keeps daily points for 120 days, then one per week. */
/** Thins old history: daily for 120 days, Mondays for a year, each month's first Monday before that. */
export function compactHistory(db, now = Date.now()) {
  let n = db.run(`DELETE FROM history WHERE day < ? AND strftime('%w', day) <> '1'`, daysAgo(120, now)).changes;
  n += db.run(`DELETE FROM history WHERE day < ? AND CAST(strftime('%d', day) AS INTEGER) > 7`, daysAgo(365, now)).changes;
  return n;
}

// Holding value: map a holding's grade/condition to the right price. A played card uses a real
// price for its condition when one is known (v.cond); otherwise the Near Mint price, never a guess.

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
  const c = (h.condition ?? 'NM').toUpperCase();
  const real = c !== 'NM' ? v.cond?.[c] : null;
  if (real) return { value: real, basis: c };
  return { value: v.raw ?? null, basis: 'raw' };
}
