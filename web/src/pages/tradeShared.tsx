import { useEffect, useState } from 'preact/hooks';
import { money, othersImage } from '../lib/format';
import { accountsEnabled } from '../lib/supabase';
import type { Card, Holding } from '../lib/types';
import { offers as loadOffers, values, waitingOn, type Trader, type TradeCard } from '../lib/trade';
import { useAccount } from '../components/Account';
import { Thumb } from '../components/Thumb';
import { GradeBadge } from '../components/ui';
import { IconX } from '../components/icons';

/** The small pieces every Trade screen uses.
 *
 * Split out of Trade.tsx, which had grown to 791 lines. The code is unchanged.
 */

/** Reloads whenever trading data changes here, or the account changes. */
export function useReload(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const bump = () => setN((x) => x + 1);
    addEventListener('comps:trade', bump);
    return () => removeEventListener('comps:trade', bump);
  }, []);
  return n;
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; error: string | null; loading: boolean } {
  const [state, setState] = useState<{ data: T | undefined; error: string | null; loading: boolean }>({ data: undefined, error: null, loading: true });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    fn().then((data) => live && setState({ data, error: null, loading: false }))
      .catch((e) => live && setState((s) => ({ data: s.data, error: (e as Error).message, loading: false })));
    return () => { live = false; };
  }, deps);
  return state;
}

export const cardOf = (c: TradeCard) => ({ id: c.card_id, name: c.name, game: 'pokemon' as const, image: othersImage(c.card_id, c.image), set: c.set_name ?? null, number: c.number ?? null });
export const fromCatalog = (c: Card): TradeCard => ({ card_id: c.id, name: c.name, set_name: c.set, number: c.number, image: c.image, variant: c.variant ?? null, condition: 'NM', quantity: 1, value: c.price ?? null });
export const fromHolding = (h: Holding): TradeCard => ({
  card_id: h.cardId, name: h.name, set_name: h.setName, number: h.number, image: h.imageUrl ?? h.image, variant: h.variant, grader: h.grader,
  grade: h.grade, condition: h.condition, language: h.language ?? null, quantity: h.quantity, value: h.value, holding_id: h.id,
});
/** The same card (same printing and grade) counts once per side. */
export const sameCard = (a: TradeCard, b: TradeCard) => a.card_id === b.card_id && (a.variant ?? null) === (b.variant ?? null) && (a.grader ?? null) === (b.grader ?? null) && (a.grade ?? null) === (b.grade ?? null) && (a.holding_id ?? null) === (b.holding_id ?? null);
export const displayName = (t?: Trader | null) => t?.name || (t ? `@${t.handle}` : 'Someone');

export function Avatar({ t, size = 40 }: { t?: Trader | null; size?: number }) {
  const letter = (t?.name || t?.handle || '?').slice(0, 1).toUpperCase();
  const hue = [...(t?.handle ?? '?')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return <span class="tr-avatar" style={{ width: size, height: size, fontSize: size * 0.42, '--h': hue }}>{letter}</span>;
}

export function CardTile({ c, picked, onPick, onRemove, badge }: { c: TradeCard; picked?: boolean; onPick?: () => void; onRemove?: () => void; badge?: string }) {
  const body = (
    <>
      <span class="tr-tile-art">
        <Thumb card={cardOf(c)} size="lg" banner={c.language === 'zh' ? 'Chinese' : undefined} />
        {picked && <span class="tr-check" aria-hidden="true">✓</span>}
        {badge && <span class="tr-badge">{badge}</span>}
      </span>
      <span class="tr-tile-name">{c.name}</span>
      <span class="tr-tile-meta">
        {c.value != null && <span class="num">{money(c.value)}</span>}
        {c.quantity > 1 && <span class="qty">×{c.quantity}</span>}
        {c.grader && <GradeBadge grader={c.grader} grade={c.grade} />}
        {c.variant === 'sealed' && <GradeBadge sealed="Sealed" />}
      </span>
    </>
  );
  return (
    <div class={`tr-tile ${picked ? 'picked' : ''}`}>
      {onPick ? <button type="button" class="tr-tile-btn" aria-pressed={picked} onClick={onPick}>{body}</button> : <div class="tr-tile-btn static">{body}</div>}
      {onRemove && <button type="button" class="tr-remove" onClick={onRemove} aria-label={`Remove ${c.name}`}><IconX size={13} /></button>}
    </div>
  );
}

/** Fills in today's value for cards that don't have one yet. */
export async function withValues(cards: TradeCard[]): Promise<TradeCard[]> {
  const missing = cards.filter((c) => c.value == null);
  if (!missing.length) return cards;
  const v = await values(missing).catch(() => missing.map(() => null));
  const found = new Map(missing.map((c, i) => [c, v[i]]));
  return cards.map((c) => (found.has(c) ? { ...c, value: found.get(c) ?? null } : c));
}

/** Open offers sent to me, for the badge on the Trade tab. */
export function useTradeWaiting(): number {
  const user = useAccount();
  const reload = useReload();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!accountsEnabled || !user) { setN(0); return; }
    let live = true;
    const check = () => loadOffers().then((list) => live && setN(waitingOn(list, user.id).length)).catch(() => {});
    check();
    const t = setInterval(() => document.visibilityState === 'visible' && check(), 60_000);
    return () => { live = false; clearInterval(t); };
  }, [user?.id, reload]);
  return n;
}
