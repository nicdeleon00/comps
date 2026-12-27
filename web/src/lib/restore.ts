// Reading back a file written by Download backup (docs/design/csv.md covers the CSV; this is the
// JSON). The CSV is the readable copy and already imports; this is the complete one, and until now
// nothing could read it, so the binder a card was filed in had no way home.
//
// Restoring goes through the ordinary import: every row carries its Comps ID, which the matcher
// already treats as an exact match, so a backup takes the same tested path as any other file and
// lands in the same review list. Nothing here adds cards by itself.
import type { FileRow } from './csvImport';
import type { Binder } from './binders';

/** A card as `backup.ts` writes it. Everything is optional: an older backup has fewer fields. */
type SavedHolding = {
  id?: string; cardId?: string; name?: string; setName?: string | null; number?: string | null;
  variant?: string | null; grader?: string | null; grade?: string | null; condition?: string;
  quantity?: number; costBasis?: number | null; acquiredAt?: string | null; notes?: string | null;
  language?: string | null; customValue?: number | null; binderId?: string | null;
};

export type Backup = { rows: FileRow[]; binders: Binder[]; mainBinderName: string | null; cards: number };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 'zh' and 'ja' as the importer spells them; everything else is English. */
function language(v: unknown): 'en' | 'ja' | 'zh' {
  const l = str(v).toLowerCase();
  return l === 'zh' || l === 'ja' ? l : 'en';
}

/**
 * Is this text a Comps backup? Checked before the CSV reader sees it, so a JSON file that isn't
 * one of ours says so plainly instead of failing as a CSV with no Name column.
 */
export function looksLikeBackup(text: string): boolean {
  const t = text.trimStart();
  if (!t.startsWith('{')) return false;
  try {
    const j = JSON.parse(t);
    return Boolean(j && typeof j === 'object' && Array.isArray((j as { holdings?: unknown }).holdings));
  } catch { return false; }
}

/**
 * Turns a backup into rows the importer can match, plus the binders to put back first.
 *
 * Only binders a card actually refers to are returned: a binder you emptied and deleted before the
 * backup was written is not resurrected by restoring it. Cards whose binder is missing from the
 * file (an older backup, or one hand-edited) import into Main, which is what `binderOf` does for an
 * unknown binder anyway, so nothing is ever orphaned.
 */
export function readBackup(text: string): Backup | { error: string } {
  let j: { holdings?: unknown; binders?: unknown; mainBinderName?: unknown };
  try { j = JSON.parse(text); } catch { return { error: "We couldn't read this backup file." }; }
  const saved = Array.isArray(j.holdings) ? (j.holdings as SavedHolding[]) : null;
  if (!saved) return { error: "This JSON isn't a Comps backup. Use the file called comps-backup-….json." };
  if (!saved.length) return { error: 'This backup has no cards in it.' };

  const rows: FileRow[] = [];
  const wanted = new Set<string>();
  saved.forEach((h, i) => {
    if (!h || typeof h !== 'object') return;
    const id = str(h.cardId);
    const name = str(h.name);
    if (!id && !name) return;                       // nothing to match on
    if (h.binderId) wanted.add(String(h.binderId));
    rows.push({
      line: String(i + 1),
      name,
      set: str(h.setName),
      number: str(h.number),
      // The matcher reads the Comps ID first, so the printing never has to be guessed from a label.
      printing: str(h.variant),
      condition: (str(h.condition) || 'NM').toUpperCase(),
      conditionRead: Boolean(h.condition),
      grader: h.grader ? str(h.grader) : null,
      grade: h.grade != null ? String(h.grade) : null,
      quantity: Math.min(999, Math.max(1, Math.round(num(h.quantity) ?? 1))),
      paid: num(h.costBasis),
      date: h.acquiredAt ? str(h.acquiredAt) : null,
      language: language(h.language),
      myValue: num(h.customValue),
      notes: h.notes ? str(h.notes) : null,
      id: id || null,
      binderId: h.binderId ? String(h.binderId) : null,
    });
  });
  if (!rows.length) return { error: 'This backup has no cards in it.' };

  const binders = (Array.isArray(j.binders) ? (j.binders as Binder[]) : [])
    .filter((b) => b && typeof b.id === 'string' && typeof b.name === 'string' && wanted.has(b.id))
    .map((b, i) => ({ id: b.id, name: String(b.name).slice(0, 40), createdAt: num(b.createdAt) ?? Date.now(), order: num(b.order) ?? i }));

  const main = typeof j.mainBinderName === 'string' ? j.mainBinderName.slice(0, 40) : null;
  return { rows, binders, mainBinderName: main, cards: rows.reduce((n, r) => n + (r.quantity ?? 1), 0) };
}
