/** What a sale brought in and, only when we know what was paid, what was made on it. */
export type SaleAmounts = { price: number; fees: number; cost: number | null; quantity: number; deleted?: boolean };

const cents = (x: number) => Math.round(x * 100) / 100;
export const received = (s: SaleAmounts) => cents(s.price * s.quantity - s.fees);
export const made = (s: SaleAmounts) => (s.cost == null ? null : cents(received(s) - s.cost * s.quantity));

export function saleTotals(sales: SaleAmounts[]) {
  const live = sales.filter((s) => !s.deleted);
  const known = live.filter((s) => s.cost != null);
  return {
    cards: live.reduce((n, s) => n + s.quantity, 0),
    received: cents(live.reduce((n, s) => n + received(s), 0)),
    profit: cents(known.reduce((n, s) => n + made(s)!, 0)),
    knownCards: known.reduce((n, s) => n + s.quantity, 0),
  };
}

/** Marketplace fees on a sale, from your selling costs in Settings: a percentage of the total plus a fixed charge. */
export const estimateFees = (price: number, quantity: number, pct: number, fixed: number) => (price > 0 ? cents(price * quantity * (pct / 100) + fixed) : 0);
