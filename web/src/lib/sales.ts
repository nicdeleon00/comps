// What you sold. Kept in this browser and, signed in, in the `sales` table (one row per sale, never
// removed: undoing marks it). A row not yet on the server is `pending` and goes up on the next load.

import type { SaleAmounts } from './saleMath';
import { accountsEnabled, currentUser, rest } from './supabase';

export type Sale = SaleAmounts & {
  id: string; card_id: string; name: string; set_name: string | null; number: string | null; image: string | null; variant: string | null;
  grader: string | null; grade: string | null; condition: string; language: string | null; sold_at: string; created_at: number; deleted: boolean;
};
type Local = Sale & { pending?: boolean };

const KEY = 'comps.sales';
const read = (): Local[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Local[]; } catch { return []; } };
const write = (xs: Local[]) => localStorage.setItem(KEY, JSON.stringify(xs));
const signedIn = () => accountsEnabled && Boolean(currentUser());

async function push() {
  const pending = read().filter((s) => s.pending);
  if (!pending.length || !signedIn()) return;
  await rest('sales?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(pending.map(({ pending: _, ...s }) => s)) });
  const sent = new Map(pending.map((s) => [s.id, s.deleted]));
  write(read().map((s) => (sent.get(s.id) === s.deleted ? { ...s, pending: false } : s)));
}

/** Saves (or re-saves) one sale here first, then to the account if it can. Throws only if this browser can't store it. */
export function saveSale(sale: Sale) {
  write([{ ...sale, pending: true }, ...read().filter((s) => s.id !== sale.id)]);
  push().catch(() => {}); // offline: it goes up next time
}

/** Every sale, newest first, undone ones left out. */
export async function loadSales(): Promise<Sale[]> {
  if (signedIn()) {
    try {
      await push();
      const remote: Sale[] = [];
      for (let pages = 0; pages < 100; pages++) {
        const rows = await rest<Sale[]>(`sales?select=*&order=created_at.desc,id.asc&limit=1000&offset=${remote.length}`);
        if (!rows.length) break;
        remote.push(...rows);
      }
      const waiting = read().filter((s) => s.pending);
      const ids = new Set(waiting.map((s) => s.id));
      write([...waiting, ...remote.filter((s) => !ids.has(s.id))]);
    } catch {} // offline: show what this browser has
  }
  return read().filter((s) => !s.deleted).sort((a, b) => b.sold_at.localeCompare(a.sold_at) || b.created_at - a.created_at);
}
