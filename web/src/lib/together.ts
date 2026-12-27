// Two collections looked at side by side (docs/team/NEXT.md, item 2). Each card stays somebody's:
// nothing is merged into a shared pile. Pure functions, nothing stored.

export type Copy = { cardId: string; variant: string | null; grader?: string | null; grade?: string | null; language?: string | null; quantity: number };
export type Pair<T extends Copy> = { key: string; mine: T[]; theirs: T[] };

/** The same card, printing, grade and language. */
const keyOf = (c: Copy) => `${c.cardId}|${c.variant ?? ''}|${c.grader ? `${c.grader} ${c.grade}` : ''}|${c.language ?? ''}`;

/** Splits two collections into what both have, only you have, and only they have. */
export function compare<T extends Copy>(mine: T[], theirs: T[]): { both: Pair<T>[]; onlyMine: Pair<T>[]; onlyTheirs: Pair<T>[] } {
  const all = new Map<string, Pair<T>>();
  const put = (c: T, side: 'mine' | 'theirs') => {
    const key = keyOf(c);
    let p = all.get(key);
    if (!p) all.set(key, (p = { key, mine: [], theirs: [] }));
    p[side].push(c);
  };
  mine.forEach((c) => put(c, 'mine'));
  theirs.forEach((c) => put(c, 'theirs'));
  const pairs = [...all.values()];
  return {
    both: pairs.filter((p) => p.mine.length && p.theirs.length),
    onlyMine: pairs.filter((p) => !p.theirs.length),
    onlyTheirs: pairs.filter((p) => !p.mine.length),
  };
}

export const count = (xs: Copy[]) => xs.reduce((n, c) => n + c.quantity, 0);
