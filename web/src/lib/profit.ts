import type { Holding } from './types';

/**
 * Profit for a list of holdings (docs/design/profit.md). Only copies with BOTH a price paid and a
 * value count. A missing price paid is never guessed.
 */
export function profitOf(items: Holding[]) {
  let paid = 0, profit = 0, covered = 0, copies = 0;
  for (const h of items) {
    copies += h.quantity;
    if (h.costBasis == null || h.value == null) continue;
    covered += h.quantity;
    paid += h.costBasis * h.quantity;
    profit += (h.value - h.costBasis) * h.quantity;
  }
  return { paid, profit, covered, copies, pct: paid > 0 ? profit / paid : null };
}

/** Copies with no price paid, most valuable first (the "What you paid" list). */
export const missingPaid = (items: Holding[]) =>
  items.filter((h) => h.costBasis == null).sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
