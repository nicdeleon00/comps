// The trade and offer calculator: two piles at market price, each counted at a percentage.

export type Line = { price: number | null; quantity: number };

const cents = (x: number) => Math.round(x * 100) / 100;

/** A side's market total, what it counts for at `pct`, and how many cards have no price (left out). */
export function side(lines: Line[], pct: number, cash = 0) {
  const market = cents(lines.reduce((n, l) => n + (l.price ?? 0) * l.quantity, 0));
  const unpriced = lines.reduce((n, l) => n + (l.price == null ? l.quantity : 0), 0);
  return { market, unpriced, counted: cents(market * (pct / 100) + cash) };
}
