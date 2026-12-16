// Binders (docs/design/binders.md): named groups of cards. The list lives in the synced settings
// (settings.binders); each card's binder is holding.binderId. Main is every card with no binder (or a
// binder that no longer exists), so nothing is ever orphaned. Main can be renamed, not deleted.
import { useData, put, invalidate } from './api';

export type Binder = { id: string; name: string; createdAt: number; order: number };
export const MAIN = 'main';
export const MAX_BINDERS = 50;

type Settings = { binders?: Binder[]; mainBinderName?: string };

/** Main first, then your binders in order. */
export function useBinders() {
  const { data } = useData<Settings>('/api/settings');
  const own = (Array.isArray(data?.binders) ? data!.binders : []).filter((b) => b && typeof b.id === 'string' && typeof b.name === 'string')
    .slice().sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  const main: Binder = { id: MAIN, name: data?.mainBinderName || 'Main', createdAt: 0, order: -1 };
  return { all: [main, ...own], own, loaded: Boolean(data) };
}

/** The binder a holding counts in: its own when that binder exists, else Main. */
export const binderOf = (binderId: string | null | undefined, own: Binder[]) => (binderId && own.some((b) => b.id === binderId) ? binderId : MAIN);

/** "Give it a name." / "You already have a binder with that name." / null when fine. */
export function nameError(name: string, all: Binder[], exceptId?: string): string | null {
  const n = name.trim();
  if (!n) return 'Give it a name.';
  if (all.some((b) => b.id !== exceptId && b.name.trim().toLowerCase() === n.toLowerCase())) return 'You already have a binder with that name.';
  return null;
}

const save = async (patch: Settings) => { await put('/api/settings', patch); invalidate('/api/'); };

export async function createBinder(name: string, own: Binder[]): Promise<Binder> {
  const b: Binder = { id: crypto.randomUUID(), name: name.trim().slice(0, 40), createdAt: Date.now(), order: own.length };
  await save({ binders: [...own, b] });
  return b;
}

export async function renameBinder(id: string, name: string, own: Binder[]) {
  if (id === MAIN) return save({ mainBinderName: name.trim().slice(0, 40) });
  return save({ binders: own.map((b) => (b.id === id ? { ...b, name: name.trim().slice(0, 40) } : b)) });
}

/** Removes the binder from the list; its cards count as Main from then on (they're moved too). */
export async function deleteBinder(id: string, own: Binder[]) {
  await save({ binders: own.filter((b) => b.id !== id) });
}

/** The binder last viewed on Collection ('all' or an id), remembered per browser. */
export const lastBinder = {
  get: (): string => { try { return localStorage.getItem('comps.collection.binder') || 'all'; } catch { return 'all'; } },
  set: (v: string) => { try { localStorage.setItem('comps.collection.binder', v); } catch {} },
};
