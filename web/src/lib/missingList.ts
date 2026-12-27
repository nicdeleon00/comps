import type { Slot, Mode } from './masterset';

const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What's still missing from a set, one line each, to paste into a message or take to a show. */
export function missingList(setName: string, slots: Slot[], mode: Mode): string {
  const lines: string[] = [];
  let total = 0;
  for (const s of slots) {
    if (mode === 'master') {
      for (const p of s.printings.filter((x) => x.have === 0)) {
        total += p.price ?? 0;
        lines.push(`#${s.number} ${s.name} · ${p.label} — ${p.price == null ? 'no price' : usd(p.price)}`);
      }
    } else if (!s.printings.some((x) => x.have > 0)) {
      const priced = s.printings.filter((x) => x.price != null).map((x) => x.price!);
      const cheapest = priced.length ? Math.min(...priced) : null;
      total += cheapest ?? 0;
      lines.push(`#${s.number} ${s.name} — ${cheapest == null ? 'no price' : usd(cheapest)}`);
    }
  }
  if (!lines.length) return `${setName}: nothing missing.`;
  return [`${setName}: ${lines.length} missing`, ...lines, '', `Near Mint market total: ${usd(total)}`].join('\n');
}
