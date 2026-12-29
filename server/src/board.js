// The featured lists on the website's Discover screen (data/board.json), chosen from published prices.

// Hand-picked shelves; ids the catalog no longer has are skipped.
const PICKS = {
  en: [246723, 590027, 253266, 284137, 534919, 246733, 497606, 451834, 550258, 246758, 253265, 477057],
  ja: [587699, 709264, 683771, 716979, 716977, 587856, 695000, 709267],
  sealed: [242436, 593355, 565606, 502005, 247654, 528040, 277324, 543846],
  sets: [517045, 246723, 590027, 534919, 253266, 284137, 497606, 550258, 451834, 477057, 246733, 263873, 728061, 587699, 709264],
};

const DAY = 86400000;
/** Change over the last `days`, or null when the history doesn't reach back that far. */
export function change(series, days) {
  if (!series || series.length < 2) return null;
  const end = Date.parse(series.at(-1)[0]);
  const start = series.find(([d]) => Date.parse(d) >= end - days * DAY);
  return start?.[1] > 0 && end - Date.parse(start[0]) >= days * DAY ? series.at(-1)[1] / start[1] - 1 : null;
}

/** Four illustrated prints that move on by one each day, whatever the market does. */
function daily(cards, now) {
  const order = (c) => (c[0] * 7919) % 104729;
  const pool = cards
    .filter((c) => c[5] === 'Illustration Rare' && /^[A-Za-z]{3,9}$/.test(c[1]) && c[6]?.length)
    .sort((a, b) => order(a) - order(b) || a[0] - b[0]);
  const picks = new Map();
  for (let i = 0; i < pool.length && picks.size < 4; i++) {
    const c = pool[(Math.floor(now / DAY) + i) % pool.length];
    if (!picks.has(c[1])) picks.set(c[1], c[0]);
  }
  return [...picks.values()];
}

/**
 * @param cards     index.json rows (English)
 * @param allIds    every product id published (English, Japanese, sealed)
 * @param seriesOf  (id, variant) => [[day, price], ...]
 */
export function buildBoard({ cards, allIds, seriesOf, now = Date.now() }) {
  const up = [], down = [];
  for (const c of cards) {
    const v = c[6]?.[0];
    if (!v || !(v[1] >= 35) || c[1].length >= 36) continue;
    const series = seriesOf(c[0], v[0]);
    const move = change(series, 7);
    if (!move || Math.abs(move) >= 0.65 || change(series, 30) == null) continue;
    (move > 0 ? up : down).push({ id: c[0], score: Math.abs(move) * Math.log(1 + v[1]) });
  }
  const best = (xs) => xs.sort((a, b) => b.score - a.score || a.id - b.id).slice(0, 6).map((x) => x.id);
  const movers = best(up).flatMap((id, i) => [id, best(down)[i]]).filter(Boolean);
  const have = new Set(allIds);
  const board = { spotlight: daily(cards, now), movers };
  for (const [k, ids] of Object.entries(PICKS)) board[k] = ids.filter((id) => have.has(id));
  const byId = new Map(cards.map((c) => [c[0], c]));
  board.history = {};
  for (const id of new Set([...board.spotlight, ...movers])) {
    const variant = byId.get(id)?.[6]?.[0]?.[0];
    if (variant) board.history[id] = { [variant]: seriesOf(id, variant).slice(-90) };
  }
  return board;
}
