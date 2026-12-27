// How much to trust each "in stock" result, from the store's history (history.json).
//
// Store systems often show stock that isn't on the shelf. Each rule below is one plain pattern we
// can point at, so every flagged result carries a reason a person can check:
//
//   stuck     a count we watched arrive and then sit still for days, never going down
//   one       a count of 1 that hasn't changed for days (the classic "ghost" unit)
//   flapping  in and out of stock again and again within a few days
//   vanishing a store whose new "in stock" items are mostly gone again within a day
//   lowForever  a chain that reports "low stock" without a count has said it for over a week
//   phantomFloor  a count the store never goes below, so that count was never on the shelf
//   sameEverywhere  one count at nearly every store carrying a product: a default, not a count
//
// Each result gets rel: { ok, score (0–1, 1 = nothing odd), why (one line, null when ok) }.
// A result is unreliable (ok: false) when any rule hits. Unreliable results don't trigger alerts
// and are hidden on the website by default.
//
// Every threshold below was measured against the real history rather than chosen: see
// docs/design/stock-reliability.md for the counts each rule flags on the live file.

const HOUR = 3600_000;
const DAY = 24 * HOUR;

export const RULES = {
  // Across every count-hold the history has measured end to end, 95% finished inside 3.6 days and
  // the longest was 7.8 days. Five days is past that, whatever the count.
  stuckDays: 5,
  // No count of 1 we have watched has ever held longer than 4.9 days before it moved.
  oneDays: 5,
  flapWindowDays: 3,
  flapTimes: 3, // times it came back in stock within the window
  // "Gone again within a day": the median gap from a count appearing to it reading 0 is 31 hours,
  // so the two-hour window this started with described nothing the history still keeps.
  vanishWithin: 24 * HOUR,
  vanishMinAppearances: 3,
  vanishShare: 0.8,
  lowDays: 7,
  floorWindowDays: 45, // how far back to look for the resting count
  floorDays: 10, // and how long the stretch has to be before we believe it
  floorReturns: 2, // times it climbed and settled back on the very same number
  sameMinStores: 20, // a default only shows itself across a lot of stores
  sameShare: 0.8, // and when nearly all of them read the very same number
};

const days = (ms) => Math.max(1, Math.floor(ms / DAY));
// `many` is there for the words an added s gets wrong. The floor reason below read "5 copys" from the
// day it was written; nothing had ever made that rule fire, so no one had read the line it produces.
const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;

/** Points [[time, count], …] of one store+product, oldest first; [] when there's no history. */
const seriesOf = (history, key) => history?.series?.[key] ?? [];

/** Times the count went from 0 (or nothing) to more than 0. */
function appearances(pts) {
  const out = [];
  for (let i = 0; i < pts.length; i++) if (pts[i][1] > 0 && (i === 0 || pts[i - 1][1] === 0)) out.push(i);
  return out;
}

/** When the count last changed: the later of the history's last point and when the entry got to how it is (stock.json's since). */
const changedAt = (pts, since) => Math.max(pts.at(-1)?.[0] ?? 0, since ?? 0);

/**
 * A count that sits still.
 *
 * Only for a store+product whose count we have actually seen change at least once: a series with a
 * single reading tells us the feed has shown one number for as long as we have been watching, which
 * is as much a fact about the age of our history as about the shelf. Without that condition the rule
 * flagged 252 of 434 live Dollar General results, and a rule that hides more than half the shelf is
 * not telling anyone anything. Once we have watched one change, a long hold is the row's own habit.
 */
export function stuck(pts, now, exact, since) {
  if (!exact || pts.length < 2) return null;
  const last = pts.at(-1);
  const at = changedAt(pts, since);
  if (!(last[1] > 0) || now - at < RULES.stuckDays * DAY) return null;
  // Within the current stretch in stock, the count never went down.
  let i = pts.length - 1;
  while (i > 0 && pts[i - 1][1] > 0) i--;
  for (let j = i + 1; j < pts.length; j++) if (pts[j][1] < pts[j - 1][1]) return null;
  return `Same count (${last[1]}) for ${plural(days(now - at), 'day')}, never sold down`;
}

/**
 * A count of 1 that never moves.
 *
 * Unlike `stuck` this judges a single reading too, and on purpose: a 1 is not a count a shelf rests
 * at. Of the 52 readings of 1 the history has watched to a conclusion, 51 dropped, half of them
 * inside a day, and none held past 4.9 days. It is also a narrow claim — 40 of 434 live results — so
 * it stays informative where "the count hasn't moved" on its own would not.
 */
export function one(pts, now, exact, since) {
  if (!exact || pts.length === 0) return null;
  const last = pts.at(-1);
  const at = changedAt(pts, since);
  if (last[1] !== 1 || now - at < RULES.oneDays * DAY) return null;
  return `Shows 1 on hand for ${plural(days(now - at), 'day')}`;
}

/**
 * In and out of stock over and over.
 *
 * This looks dead and is not. It flags none of the results currently in stock, because by the time a
 * row has settled its last few arrivals have fallen outside the three-day window. But it fires at the
 * moment of an arrival, which is the moment an alert is decided: of the 673 arrivals the history has
 * watched happen, it would have flagged 221. It is in fact the only rule here that can ever hold an
 * alert back on a result's own history — `stuck` and `one` both need days without a change, and an
 * arrival resets `since` to now, so neither can fire on one. Replaying every arrival through
 * findRestocks, this is what held back all four that the earlier filters let through.
 */
export function flapping(pts, now) {
  const since = now - RULES.flapWindowDays * DAY;
  const back = appearances(pts).filter((i) => pts[i][0] >= since).length;
  if (back < RULES.flapTimes) return null;
  return `In and out of stock ${plural(back, 'time')} in ${RULES.flapWindowDays} days`;
}

/**
 * Per store: the share of its new in-stock items that were gone again within a day.
 *
 * Some stores never really hold what their system says arrived. Of 840 arrivals the history has
 * watched to a conclusion, 679 later read 0, the median of those after 31 hours — so "by the next
 * check", fifteen minutes, described a pattern the blink fix has already taken out of the history.
 * A day is the gap the surviving pattern actually has, and it still singles out 17 stores of 211.
 */
export function vanishingStores(history) {
  const per = new Map();
  for (const [key, pts] of Object.entries(history?.series ?? {})) {
    const store = key.split('|')[0];
    const s = per.get(store) ?? { seen: 0, gone: 0 };
    for (const i of appearances(pts)) {
      const next = pts[i + 1];
      if (!next) continue; // still in stock: can't tell yet
      s.seen++;
      if (next[1] === 0 && next[0] - pts[i][0] <= RULES.vanishWithin) s.gone++;
    }
    per.set(store, s);
  }
  const out = new Map();
  for (const [store, s] of per) {
    if (s.seen >= RULES.vanishMinAppearances && s.gone / s.seen >= RULES.vanishShare) {
      out.set(store, `Items here vanish within a day (${s.gone} of ${s.seen})`);
    }
  }
  return out;
}

/**
 * The count a store keeps coming back to and never goes below.
 *
 * A Dollar General store will often carry a standing count — say 8 — that climbs when a delivery
 * lands and settles back on the same number once the real stock is gone. Those 8 were never on the
 * shelf. Returns that number, or null when the store's counts look honest (which includes every
 * store whose count has reached 0 in the window: one that really empties is one we can believe).
 */
export function phantomFloor(pts, now) {
  const win = pts.filter((p) => p[0] >= now - RULES.floorWindowDays * DAY);
  if (win.length < 3 || now - win[0][0] < RULES.floorDays * DAY) return null;
  const floor = Math.min(...win.map((p) => p[1]));
  if (!(floor > 0)) return null;
  let returns = 0;
  let above = false;
  for (const [, n] of win) {
    if (n > floor) above = true;
    else if (above) { returns++; above = false; }
  }
  return returns >= RULES.floorReturns ? floor : null;
}

/**
 * Counts that are the same at nearly every store: a catalogue default, not stock on a shelf.
 *
 * Dollar General reports "Pokémon Trading Card Pack, 10 ct" as exactly 5 at all 210 stores near
 * this ZIP code. Real stock is never identical at 210 stores. Returns product id -> that count,
 * for every product where one number covers at least `sameShare` of at least `sameMinStores`.
 */
export function sameEverywhere(doc) {
  const per = new Map();
  for (const e of doc.stock) {
    const chain = e.s.split(':')[0];
    if (!e.in || e.qty == null || !doc.chains?.[chain]?.exact) continue;
    const counts = per.get(e.p) ?? new Map();
    counts.set(e.qty, (counts.get(e.qty) ?? 0) + 1);
    per.set(e.p, counts);
  }
  const out = new Map();
  for (const [product, counts] of per) {
    let total = 0;
    let best = null;
    for (const [n, c] of counts) {
      total += c;
      if (!best || c > best[1]) best = [n, c];
    }
    if (total >= RULES.sameMinStores && best[1] / total >= RULES.sameShare) out.set(product, { count: best[0], stores: best[1], of: total });
  }
  return out;
}

/**
 * Takes a store's standing count off its shelf. At or below the floor the entry becomes "none"; above
 * it, only the surplus is real. Each changed entry keeps what the store actually said in `said`, so
 * the next run still diffs against the store's own reading, and `phantom: { floor, why }` so a person
 * can see what was taken off and why.
 *
 * Call this once the history has been updated, so the history keeps the store's own counts.
 * Returns how many entries changed.
 */
export function applyPhantomFloors(doc, history, now = doc.updatedAt) {
  const defaults = sameEverywhere(doc);
  let changed = 0;
  for (const e of doc.stock) {
    delete e.said;
    delete e.phantom;
    const chain = e.s.split(':')[0];
    if (!e.in || !doc.chains?.[chain]?.exact) continue;
    const everywhere = defaults.get(e.p);
    const floor = phantomFloor(seriesOf(history, `${e.s}|${e.p}`), now);
    // A count that is the same at nearly every store tells you nothing about this one, so none of
    // it is real; a floor only takes off what the store never goes below.
    const take = everywhere && e.qty === everywhere.count ? e.qty
      : floor != null ? floor
      : null;
    if (take == null) continue;
    e.said = { in: e.in, low: e.low, qty: e.qty };
    e.phantom = everywhere && e.qty === everywhere.count
      ? { everywhere: everywhere.count, why: `${everywhere.stores} of ${everywhere.of} stores near you show the same ${everywhere.count}: that's a default, not a count` }
      : { floor, why: `This store never goes below ${floor} of this, so ${plural(floor, 'copy', 'copies')} of the count ${floor === 1 ? 'is' : 'are'} treated as not on the shelf` };
    const real = (e.qty ?? 0) - take;
    if (real > 0) {
      e.qty = real;
    } else {
      e.in = false;
      e.low = false;
      e.qty = null;
    }
    changed++;
  }
  return changed;
}

/**
 * "Low stock" that never ends.
 *
 * Only for a chain that says "low stock" instead of a count, which is what Best Buy's API gives.
 * Dollar General reports a number and we derive `low` from it ourselves (qty <= 2, see
 * dollargeneral.js), so judging its 92 low results here would only restate `stuck` and `one` in
 * different words and double the penalty on the same evidence.
 */
export function lowForever(entry, now, exact) {
  if (exact || !entry.low || !entry.since || now - entry.since < RULES.lowDays * DAY) return null;
  return `"Low stock" for ${plural(days(now - entry.since), 'day')}`;
}

/** Adds rel to every in-stock entry of doc.stock, from history. Returns how many were flagged. */
export function scoreReliability(doc, history, now = doc.updatedAt) {
  const vanishing = vanishingStores(history);
  let flagged = 0;
  for (const e of doc.stock) {
    if (!e.in) { delete e.rel; continue; }
    const chain = e.s.split(':')[0];
    const exact = Boolean(doc.chains?.[chain]?.exact);
    const pts = seriesOf(history, `${e.s}|${e.p}`);
    const reasons = [stuck(pts, now, exact, e.since), one(pts, now, exact, e.since), flapping(pts, now), vanishing.get(e.s) ?? null, lowForever(e, now, exact)].filter(Boolean);
    // Each pattern takes a share off; two or more together leave little.
    const score = Math.round(Math.max(0, 1 - 0.45 * reasons.length) * 100) / 100;
    e.rel = { ok: reasons.length === 0, score, why: reasons[0] ?? null };
    if (!e.rel.ok) flagged++;
  }
  return flagged;
}
