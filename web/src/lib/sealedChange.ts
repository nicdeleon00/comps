/**
 * Change from the price saved `days` ago to today's. Null unless we really have a price from then
 * (up to 3 days older, for a missed refresh): a shorter history is never passed off as 7 or 30 days.
 */
export function changeOver(points: { d: string; v: number }[], price: number | null | undefined, days: number, now: number): number | null {
  if (!(price && price > 0)) return null;
  const day = (back: number) => new Date(now - back * 86400000).toISOString().slice(0, 10);
  const end = day(days);
  let base: { d: string; v: number } | undefined;
  for (const p of points) if (p.d <= end) base = p;
  return base && base.v > 0 && base.d >= day(days + 3) ? price / base.v - 1 : null;
}
