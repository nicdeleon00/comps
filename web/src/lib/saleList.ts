// A list to paste into a post or a message when selling: what, which printing and condition, and the
// market price. A played card priced from Near Mint says so (docs/design/conditions.md).

export type ForSale = {
  name: string; setName?: string | null; number?: string | null; variant?: string | null; grader?: string | null; grade?: string | null;
  condition?: string | null; language?: string | null; quantity: number; value: number | null; basis?: string | null; sealedType?: string | null;
};

const PRINTING: Record<string, string> = { holofoil: 'Holo', reverseHolofoil: 'Reverse Holo', unlimitedHolofoil: 'Unlimited Holo', unlimited: 'Unlimited', '1stEditionNormal': '1st Edition', '1stEditionHolofoil': '1st Edition Holo' };
const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function line(c: ForSale) {
  const cond = (c.condition ?? 'NM').toUpperCase();
  const what = [
    c.name,
    [c.setName, c.number && `#${c.number}`].filter(Boolean).join(' '),
    c.sealedType ? 'Sealed' : c.variant ? PRINTING[c.variant] : '',
    c.sealedType ? '' : c.grader ? `${c.grader} ${c.grade}` : cond,
    c.language === 'zh' ? 'Chinese' : '',
  ].filter(Boolean).join(' · ');
  const nmOnly = !c.sealedType && !c.grader && cond !== 'NM' && c.basis === 'raw';
  const price = c.value == null ? 'no market price' : `${usd(c.value)}${c.quantity > 1 ? ' each' : ''}${nmOnly ? ' (Near Mint price)' : ''}`;
  return `${c.quantity > 1 ? `${c.quantity}× ` : ''}${what} — ${price}`;
}

/** Dearest first, with a total of the ones that have a price. */
export function saleList(cards: ForSale[]): string {
  const sorted = [...cards].sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const total = sorted.reduce((n, c) => n + (c.value ?? 0) * c.quantity, 0);
  const unpriced = sorted.filter((c) => c.value == null).length;
  return [...sorted.map(line), '', `Market total: ${usd(total)}${unpriced ? ` (${unpriced} without a price not counted)` : ''}`].join('\n');
}
