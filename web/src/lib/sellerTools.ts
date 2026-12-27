type Held = { id: string; cardId: string; variant: string | null; grader: string | null; grade: string | null; quantity: number; total: number | null; value: number | null; change7d: number | null; name: string };

/** Ids of holdings whose card (same printing and grade) you have more than one of. */
export function duplicateIds(items: Held[]): Set<string> {
  const groups = new Map<string, Held[]>();
  for (const h of items) {
    const k = `${h.cardId}|${h.variant ?? ''}|${h.grader ?? ''}|${h.grade ?? ''}`;
    const g = groups.get(k);
    if (g) g.push(h); else groups.set(k, [h]);
  }
  const out = new Set<string>();
  for (const g of groups.values()) if (g.reduce((n, h) => n + h.quantity, 0) > 1) g.forEach((h) => out.add(h.id));
  return out;
}

/** The holdings that moved your total the most this week, in dollars. */
export function movers<T extends Held>(items: T[], limit = 3): { h: T; change: number }[] {
  return items
    .flatMap((h) => (h.total != null && h.change7d != null && h.change7d > -1 ? [{ h, change: h.total - h.total / (1 + h.change7d) }] : []))
    .filter((x) => Math.abs(x.change) >= 1)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, limit);
}

/**
 * One price for a lot, split over the cards in proportion to what each is worth: what you paid per
 * copy, by holding id. Null when a card has no value, since then there's nothing fair to split by.
 */
export function splitPaid(items: Held[], total: number): Map<string, number> | null {
  if (!(total >= 0) || !items.length || items.some((h) => !(h.value! > 0))) return null;
  const worth = items.reduce((n, h) => n + h.value! * h.quantity, 0);
  return new Map(items.map((h) => [h.id, Math.round((total * (h.value! / worth)) * 100) / 100]));
}
