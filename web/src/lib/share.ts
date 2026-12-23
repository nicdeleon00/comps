// Share links: a private link to your collection that anyone can open without an account
// (see the "share links" part of supabase/schema.sql). The page that opens it is pages/Shared.tsx.

import { rest, rpc, publicRpc, accountsEnabled } from './supabase';
import { BASE } from './router';
import { post } from './api';

export type ShareSettings = { token: string; title: string | null; show_values: boolean; show_trade: boolean; hidden: string[]; views: number; created_at: number; listed: boolean };
/** A listed collector in Collectors. */
export type Collector = {
  token: string; title: string | null; name: string | null; handle: string | null; area: string | null; trader: boolean;
  cards: number; uniq: number; graded: number; preview: string[]; updated_at: number | null;
};
export type SharedProfile = {
  title: string | null; name: string | null; handle: string | null; area: string | null; trader: boolean;
  cards: number; unique: number; graded: number; updated_at: number | null; show_values: boolean; show_trade: boolean; since: number;
};
export type SharedCard = {
  id: string; card_id: string; name: string; set_name: string | null; number: string | null; image: string | null; variant: string | null;
  grader: string | null; grade: string | null; condition: string | null; language: string | null; quantity: number;
  custom_value: number | null; added_at: number | null;
  /** Filled in here: one copy's value (your own value, else today's market price). */
  value?: number | null;
};
export type SharedTradeCard = Omit<SharedCard, 'id' | 'custom_value' | 'added_at'> & { kind: 'have' | 'want' };

export const shareUrl = (token: string) => `${location.origin}${BASE}/s/${token}`;
export const appUrl = (token: string) => `comps://share/${token}`;

// ---------------------------------------------------------------- your link
export async function myShare(): Promise<ShareSettings | null> {
  if (!accountsEnabled) return null;
  const select = 'collection_shares?revoked=eq.false&select=token,title,show_values,show_trade,hidden,views,created_at';
  // Without "listed" when the database doesn't have it yet, so sharing still works.
  const rows = await rest<ShareSettings[]>(`${select},listed`).catch(() => rest<ShareSettings[]>(select).then((r) => r.map((x) => ({ ...x, listed: false }))));
  return rows[0] ?? null;
}
export async function startSharing(): Promise<ShareSettings | null> {
  await rpc<string>('share_collection', {});
  return myShare();
}
export async function newLink(): Promise<ShareSettings | null> {
  await rpc<string>('stop_sharing', { renew: true });
  return myShare();
}
export const stopSharing = () => rpc('stop_sharing', { renew: false });
export async function updateShare(token: string, patch: Partial<Pick<ShareSettings, 'title' | 'show_values' | 'show_trade' | 'hidden' | 'listed'>>) {
  await rest(`collection_shares?token=eq.${token}`, { method: 'PATCH', body: JSON.stringify({ ...patch, updated_at: Date.now() }) });
}

// ---------------------------------------------------------------- collectors (signed in)
/**
 * Collectors who listed their link, a page at a time, newest activity first. Signed-in callers
 * only: being listed means other collectors can find you, not that your card count is on the open
 * web. A share link is the collector's own invitation and still opens signed out, below.
 */
export const findCollectors = (q: string, offset = 0, limit = 30) =>
  rpc<Collector[]>('find_collectors', { q: q.trim().slice(0, 60), lim: limit, off: offset });

// ---------------------------------------------------------------- someone's link (no account needed)
export const collectorName = (c: { title: string | null; name: string | null; handle: string | null }) =>
  c.title || c.name || (c.handle ? `@${c.handle}` : 'A collector');

export const sharedProfile = (token: string) => publicRpc<SharedProfile | null>('shared_profile', { code: token });

/** Every row, a page at a time (the server sends at most 1,000 per request). */
async function allPages<T>(fn: string, token: string): Promise<T[]> {
  const out: T[] = [];
  for (let pages = 0; pages < 100; pages++) {
    const rows = await publicRpc<T[]>(fn, { code: token }, `?limit=1000&offset=${out.length}`);
    if (!rows.length) break;
    out.push(...rows);
  }
  return out;
}
export const sharedCards = (token: string) => allPages<SharedCard>('shared_cards', token);
export const sharedTrade = (token: string) => allPages<SharedTradeCard>('shared_trade', token);

/** Values for shared cards: the owner's own value when they set one, else today's market price. */
export async function withValues<T extends { card_id: string; variant: string | null; grader: string | null; grade: string | null; condition: string | null; language: string | null; custom_value?: number | null }>(cards: T[]): Promise<(T & { value: number | null })[]> {
  if (!cards.length) return [];
  const res = await post<{ values: (number | null)[] }>('/api/prices', {
    items: cards.map((c) => ({ cardId: c.card_id, variant: c.variant, grader: c.grader, grade: c.grade, condition: c.condition ?? 'NM', language: c.language })),
  }).catch(() => ({ values: cards.map(() => null) }));
  return cards.map((c, i) => ({ ...c, value: c.custom_value ?? (c.language === 'zh' ? null : res.values[i] ?? null) }));
}
