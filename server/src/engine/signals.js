// Undervalued-card signals. Each signal says: "here's a price you can buy at
// (or the market is at) and here's why we think the card is worth more."

import { clamp, median, safeJSON, daysAgo, groupBy } from '../lib/util.js';
import { gradeEV, eraOf, ERA_RATES } from './grading.js';
import { gradeKey } from './valuation.js';

/**
 * How far a card may fall below its own median and still count as a dip.
 *
 * Two thirds off is already an extraordinary move for a real card. Below that the cause is nearly
 * always the price source revising a number, not the market, and presenting it as a deal would be
 * worse than saying nothing: the figures would look absurd and the "deal" would not be buyable.
 */
const DIP_FLOOR = 0.35;

export const KINDS = {
  listing: { label: 'Live listing', weight: 1 },
  dip: { label: 'Price dip', weight: 0.85 },
  ask: { label: 'Low ask', weight: 0.6 },
};

/** 0–100. Rewards deep discounts, real dollar upside and confidence. */
export function scoreSignal({ discount, upside, confidence, kind }) {
  const d = clamp((discount - 0.1) / 0.5);
  const u = clamp(Math.log10(Math.max(upside, 1)) / Math.log10(500));
  const s = clamp(0.5 * d + 0.25 * u + 0.25 * clamp(confidence));
  return Math.round(100 * s * (KINDS[kind]?.weight ?? 0.7));
}

const r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);

export function computeSignals(db, { costs }) {
  const vals = db.all(`SELECT v.*, c.game, c.release_date, c.name FROM valuations v JOIN cards c ON c.id = v.card_id
`);
  const valByKey = new Map(vals.map((v) => [`${v.card_id}|${v.variant}`, v]));
  const quotes = groupBy(
    db.all(`SELECT card_id, variant, source, data FROM quotes WHERE source = 'tcgplayer'`),
    (q) => `${q.card_id}|${q.variant}`,
  );
  const out = [];
  const push = (kind, v, price, value, confidence, data) => {
    const upside = value - price;
    const discount = 1 - price / value;
    if (!(price > 0) || !(upside > 0)) return;
    const score = scoreSignal({ discount, upside, confidence, kind });
    out.push({ kind, card_id: v.card_id, variant: v.variant, score, price: r2(price), value: r2(value), upside: r2(upside), confidence: r2(confidence), data });
  };

  for (const v of vals) {
    if (!(v.raw > 0)) continue;
    const qs = Object.fromEntries((quotes.get(`${v.card_id}|${v.variant}`) ?? []).map((q) => [q.source, safeJSON(q.data, {})]));
    const us = qs.tcgplayer?.market ?? null;

    const tp = qs.tcgplayer;

    // 1. Asks well under market.
    //
    //    This used to prefer a condition-checked TCGplayer Direct price and fall back to the plain
    //    lowest ask. The source we moved to in December doesn't publish Direct — providers/catalog.js
    //    stores `market` and `low`, nothing else — so the preferred branch had been dead for weeks
    //    while still claiming to be the main path. Every live deal came through the fallback.
    if (tp && v.raw >= 20) {
      // Far-below-market asks are nearly always played or damaged copies; a 20–40% gap on a liquid
      // card is the plausible mispricing. Confidence stays capped either way: the source gives the
      // lowest asking price and says nothing about the state of the card behind it.
      const low = tp.low;
      if (low > 0 && low >= v.raw * 0.6 && low <= v.raw * 0.8) {
        push('ask', v, low, v.raw, Math.min(0.45, v.confidence), { source: 'tcgplayer', market: us });
      }
    }
  }

  // 2. Dips versus our own 30-day history. Only days priced by the source we use now count: a
  //    median that mixes in a retired source's prices invents discounts that were never real.
  const switchDay = db.get("SELECT value FROM settings WHERE key = 'priceSwitchDay'")?.value ?? '';
  const since = daysAgo(32) > switchDay ? daysAgo(32) : switchDay;
  const recent = daysAgo(2);
  const hist = groupBy(db.all('SELECT card_id, variant, day, raw FROM history WHERE day >= ? AND raw > 0', since), (h) => `${h.card_id}|${h.variant}`);
  for (const [key, pts] of hist) {
    const v = valByKey.get(key);
    if (!v || !(v.raw >= 10)) continue;
    const base = pts.filter((p) => p.day < recent);
    if (base.length < 10) continue;
    const m = median(base.map((p) => p.raw));
    // A dip is a card that slipped, so the drop has to be big enough to notice and small enough to
    // believe. Past about two thirds off it is almost always the source changing its mind rather
    // than the market moving: a Shadowless 1st Edition Charizard went from $100,000 to $500 in a
    // day, and whichever of those is wrong, calling it "down 99%" would be the site lying to you.
    if (m > 0 && v.raw <= m * 0.78 && v.raw >= m * DIP_FLOOR) {
      push('dip', v, v.raw, m, v.confidence * clamp(base.length / 25, 0.5, 1), { median30: r2(m), points: base.length });
    }
  }

  // 3. Live eBay listings under fair value.
  const listings = db.all('SELECT * FROM listings WHERE fetched_at > ?', Date.now() - 36 * 3600_000);
  const spreadOk = new Set(db.all('SELECT card_id || \'|\' || variant AS k FROM spreads WHERE profit > 0').map((r) => r.k));
  for (const l of listings) {
    const key = `${l.card_id}|${l.variant}`;
    const v = valByKey.get(key);
    if (!v) continue;
    const gk = gradeKey(l.grader, l.grade);
    const value = gk ? v[gk] : v.raw;
    if (!(value > 0)) continue;
    const total = l.price + (l.shipping ?? 0);
    if (total > value * 0.85 || value - total < 5) continue;
    const data = { itemId: l.item_id, title: l.title, url: l.url, image: l.image, seller: l.seller, feedback: l.feedback, shipping: l.shipping, grader: l.grader, grade: l.grade, gradeKey: gk ?? 'raw' };
    // A cheap raw copy of a card with a strong graded premium is a double win.
    if (!gk && spreadOk.has(key) && v.psa10) {
      const g = gradeEV({ ...v, raw: total }, costs, ERA_RATES[eraOf(v.release_date)]);
      if (g && g.profit > 0) data.grading = { ev: g.ev, profit: g.profit, roi: g.roi, breakEven: g.breakEven };
    }
    push('listing', v, total, value, v.confidence * (l.feedback >= 99.5 ? 1 : 0.9), data);
  }

  const t = Date.now();
  db.tx(() => {
    db.run('DELETE FROM signals');
    for (const s of out) {
      db.run(`INSERT INTO signals (kind, card_id, variant, score, price, value, upside, confidence, data, computed_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        s.kind, s.card_id, s.variant, s.score, s.price, s.value, s.upside, s.confidence, JSON.stringify(s.data ?? {}), t);
    }
  });
  return out.length;
}
