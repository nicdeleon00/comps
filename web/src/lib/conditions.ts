/** Raw conditions from best to worst. The source doesn't price every one of them for every card. */
export const WEAR = ['NM', 'LP', 'MP', 'HP', 'DMG'];

/**
 * The published price to use for a copy in `condition`, and which condition it belongs to.
 *
 * The source prices whatever it has listings for, so gaps are common: 42% of printings that carry
 * any condition price have no Heavily Played one. Falling back to Near Mint there, as this used to,
 * valued a beaten card at the price of a perfect one — a Shining Celebi in Heavily Played came out
 * at $949.99 with the source's own Moderately Played price sitting at $385.34.
 *
 * So take the nearest published price, more worn first. A copy is never worth more than one in
 * better condition, so stepping down can only understate, while stepping up overstates. Only when
 * nothing worse is priced do we step up, and then to the closest. Every price used is one the
 * source published; nothing is scaled or interpolated. The caller gets the condition the price
 * belongs to, so the page can say which one it used.
 */
export function conditionPrice(cond: string | null | undefined, by: Record<string, number> | undefined) {
  const none = { price: null as number | null, from: null as string | null };
  const asked = WEAR.indexOf((cond ?? 'NM').toUpperCase());
  if (asked <= 0) return none;                                  // Near Mint, or a code we don't know
  for (let i = asked; i < WEAR.length; i++) if ((by?.[WEAR[i]] ?? 0) > 0) return { price: by![WEAR[i]], from: WEAR[i] };
  for (let i = asked - 1; i > 0; i--) if ((by?.[WEAR[i]] ?? 0) > 0) return { price: by![WEAR[i]], from: WEAR[i] };
  return none;
}
