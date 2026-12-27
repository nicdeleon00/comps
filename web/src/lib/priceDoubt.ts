/**
 * A price that moved further than we believe: more than three times above or below what the card
 * usually sold for over the last year. The price itself is never changed; the page just says so.
 * Returns the usual price, or null when there's nothing to say.
 */
export function doubtfulFrom(history: { d: string; v: number }[], price: number | null | undefined, today: string): number | null {
  if (!(price && price > 0)) return null;
  const from = new Date(Date.parse(today) - 365 * 86400000).toISOString().slice(0, 10);
  const past = history.filter((p) => p.d >= from && p.v > 0).map((p) => p.v).sort((a, b) => a - b);
  if (past.length < 8) return null;
  const mid = past.length >> 1;
  const usual = past.length % 2 ? past[mid] : (past[mid - 1] + past[mid]) / 2;
  // Cheap cards swing by multiples over pennies.
  if (Math.max(price, usual) < 10) return null;
  return price > usual * 3 || price < usual / 3 ? usual : null;
}

/**
 * How much to trust the number above.
 *
 * `doubtful` wins over the score. The score counts sources and how fresh they are, so a single
 * source repeating one odd price all week still reads as high confidence — which is exactly when
 * the note below says the price moved further than we believe. Saying both at once tells the
 * reader nothing, so when we doubt the price we say that instead.
 */
export function confidenceLabel(c: number | null | undefined, n: number, doubtful = false) {
  return confidenceFacts(c, n, doubtful).join(' · ');
}

/** The same two facts kept apart, for a line narrow enough that it has to break between them. */
export function confidenceFacts(c: number | null | undefined, n: number, doubtful = false): string[] {
  if (c == null) return [];
  const word = doubtful ? 'Price in doubt' : c >= 0.8 ? 'High confidence' : c >= 0.6 ? 'Good confidence' : 'Thin data';
  return [word, `${n} source${n === 1 ? '' : 's'}`];
}
