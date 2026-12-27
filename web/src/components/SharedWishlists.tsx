import { useState } from 'preact/hooks';
import { post, put, useData, invalidate } from '../lib/api';
import { Link } from '../lib/router';
import { money, cardHref } from '../lib/format';
import type { Card } from '../lib/types';
import { rpc, rest, currentUser } from '../lib/supabase';
import { useAsync, displayName } from '../pages/tradeShared';
import { Thumb } from './Thumb';
import { CardSub } from './Rows';
import { Empty, SkRows, toast } from './ui';

type Person = { user_id: string; handle: string; name: string | null };
type Wish = { card_id: string; variant: string | null; handled: boolean; mine: boolean };

/** The switch for your own list, and the lists other collectors have switched on. Signed in only. */
export function SharedWishlists() {
  const { data: settings } = useData<{ shareWishlist?: boolean }>('/api/settings');
  const people = useAsync(() => rpc<Person[]>('wishlists', {}).catch(() => []), []);
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const them = people.data?.find((p) => p.user_id === open) ?? null;
  const list = useAsync(async () => {
    if (!open) return null;
    const wishes = await rpc<Wish[]>('wishlist_of', { owner: open });
    const { items } = await post<{ items: (Card | null)[] }>('/api/lookup', { items: wishes.map((w) => ({ cardId: w.card_id, variant: w.variant })) });
    return wishes.flatMap((w, i) => (items[i] ? [{ ...w, card: items[i]! }] : []));
  }, [open, tick]);

  const share = async (on: boolean) => {
    try { await put('/api/settings', { shareWishlist: on }); invalidate('/api/settings'); toast(on ? 'Your list is visible to collectors' : 'Your list is private'); } catch (e) { toast((e as Error).message); }
  };
  const mark = async (w: Wish) => {
    const key = `${w.card_id}|${w.variant ?? ''}`;
    try {
      if (w.mine) await rest(`wish_marks?owner=eq.${open}&card_key=eq.${encodeURIComponent(key)}&by_user=eq.${currentUser()!.id}`, { method: 'DELETE' });
      else await rest('wish_marks', { method: 'POST', body: JSON.stringify({ owner: open, card_key: key }) });
      setTick((t) => t + 1);
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <section class="section">
      <div class="section-head"><h2>Wishlists</h2></div>
      <label class="stock-switch">
        <span>Let other collectors see my watchlist (never my target prices)</span>
        <span class="switch"><input type="checkbox" checked={Boolean(settings?.shareWishlist)} onChange={(e) => share((e.target as HTMLInputElement).checked)} /><span /></span>
      </label>
      <p class="note">When this is on, anyone signed in to Comps can see it. You need a collector profile (under Trade) for it to show.</p>
      {people.data && !people.data.length && <p class="muted">Nobody else is sharing a list yet.</p>}
      <div class="chips">
        {(people.data ?? []).map((p) => <button class="chip" aria-pressed={open === p.user_id} onClick={() => setOpen(open === p.user_id ? null : p.user_id)}>{displayName(p as never)}</button>)}
      </div>
      {them && (list.loading && !list.data ? <SkRows n={4} /> : !list.data?.length ? <Empty title="Nothing on their list" /> : (
        <div class="list">
          {list.data.map((w) => (
            <div class="row wish-row" key={`${w.card_id}|${w.variant}`}>
              <Link href={cardHref(w.card.id)}><Thumb card={w.card} /></Link>
              <div class="row-main">
                <div class="row-title ellipsis">{w.card.name}</div>
                <CardSub c={w.card} />
                <div class="row-meta left">{money(w.card.price)}{w.handled && !w.mine ? ' · Already handled' : ''}</div>
              </div>
              {(!w.handled || w.mine) && <button class="btn sm" aria-pressed={w.mine} onClick={() => mark(w)}>{w.mine ? 'Handled ✓' : 'I’ve got this'}</button>}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
