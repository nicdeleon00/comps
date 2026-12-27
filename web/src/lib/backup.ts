// Your collection as files you keep: JSON (everything) and CSV (opens in Excel or Google Sheets).
import type { Holding } from './types';
import { compsCsv } from './csv';
import { get } from './api';
import { loadSales } from './sales';

// Everything a copy IS, not what it is currently worth. `value` and `total` are a snapshot of the
// day's prices and come back on their own; the rest cannot be worked out again from anything else,
// so leaving one out loses it for good. `game`, `sealedType`, `language`, `customValue` and
// `binderId` were missing here — a Chinese card came back as an English one priced off the market
// instead of at the value you typed, and every card came back in Main whatever binder you filed it
// in. Add a field to Holding that a person can set, and it belongs in this list.
const FIELDS = ['id', 'cardId', 'game', 'name', 'setName', 'number', 'variant', 'grader', 'grade', 'condition', 'quantity',
  'costBasis', 'acquiredAt', 'notes', 'createdAt', 'updatedAt', 'language', 'customValue', 'binderId', 'sealedType',
  'value', 'total', 'image'] as const;

function save(name: string, type: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Downloads the collection as a JSON and a CSV file. Returns how many cards were saved. */
export async function downloadBackup(items: Holding[]): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const cards = items.reduce((n, h) => n + (h.quantity || 1), 0);
  const rows = items.map((h) => Object.fromEntries(FIELDS.map((f) => [f, (h as unknown as Record<string, unknown>)[f] ?? null])));
  const sales = await loadSales().catch(() => []);
  // Binder names live in settings, not on the cards, so a backup of the cards alone restores every
  // binderId to a binder that no longer exists — which counts as Main. Save the list with them.
  type Settings = { binders?: unknown[]; mainBinderName?: string };
  const settings: Settings = await get<Settings>('/api/settings').catch(() => ({}));
  save(`comps-backup-${day}-${cards}-cards.json`, 'application/json',
    JSON.stringify({ exportedAt: new Date().toISOString(), cards, lines: rows.length, holdings: rows, sales,
      binders: settings.binders ?? [], mainBinderName: settings.mainBinderName ?? null }, null, 1));
  // The CSV is the readable "Comps CSV" (docs/design/csv.md) that Import reads back; the JSON is the full copy.
  // Set sizes from the catalog, so Number reads as printed (125/197). Without them, the number alone.
  const totals = new Map<string, string | null>();
  try {
    const idx = await get<{ cards: [number, string, string, string | null, string | null][] }>('/api/index');
    const want = new Set(items.map((h) => h.cardId));
    for (const r of idx.cards ?? []) if (want.has(`tcg:${r[0]}`)) totals.set(`tcg:${r[0]}`, r[4]);
  } catch { /* the CSV still saves without set sizes */ }
  setTimeout(() => save(`comps-collection-${day}-${cards}-cards.csv`, 'text/csv;charset=utf-8', compsCsv(items, totals)), 400);
  return cards;
}
