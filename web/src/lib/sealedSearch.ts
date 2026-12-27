/** Sealed products matching the search words ("surging sparks etb"), dearest first. */
const ALIAS: Record<string, string> = { etb: 'elite trainer box', bb: 'booster box' };
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function searchSealed<T extends [number, string, string, string, number | null, ...unknown[]]>(items: T[], words: string[], sets: Record<string, [string, ...unknown[]]>): T[] {
  if (!words.length) return [];
  const want = words.flatMap((w) => (ALIAS[w] ?? w).split(' '));
  return items.filter((i) => {
    const hay = norm(`${i[1]} ${i[2]} ${sets[i[3]]?.[0] ?? ''}`).split(' ');
    return want.every((w) => hay.some((h) => h.startsWith(w)));
  }).sort((a, b) => (b[4] ?? -1) - (a[4] ?? -1));
}
