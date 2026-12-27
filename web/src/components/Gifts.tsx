import { useState } from 'preact/hooks';
import { rpc, rest, currentUser, accountsEnabled } from '../lib/supabase';
import { traders, tradersById, type Trader } from '../lib/trade';
import { syncNow } from '../lib/sync';
import { invalidate } from '../lib/api';
import { useAsync, displayName } from '../pages/tradeShared';
import { Field, toast } from './ui';

type Gift = { id: string; from_user: string; to_user: string; name: string; set_name: string | null; number: string | null; quantity: number };

/** Gifts waiting on an answer: ones for you to accept, and ones you sent. */
export function GiftsWaiting() {
  const [tick, setTick] = useState(0);
  const me = accountsEnabled ? currentUser() : null;
  const data = useAsync(async () => {
    if (!me) return null;
    const gifts = await rest<Gift[]>('gifts?status=eq.open&select=*&order=created_at.desc&limit=100').catch(() => []);
    const people = await tradersById([...new Set(gifts.map((g) => (g.to_user === me.id ? g.from_user : g.to_user)))]).catch(() => [] as Trader[]);
    return { gifts, people: new Map(people.map((t) => [t.user_id, displayName(t)])) };
  }, [me?.id, tick]);
  if (!me || !data.data?.gifts.length) return null;

  const answer = async (g: Gift, a: 'accepted' | 'declined' | 'cancelled') => {
    try {
      await rpc('answer_gift', { gift: g.id, answer: a });
      if (a === 'accepted') { await syncNow(); invalidate('/api/'); toast(`${g.name} is in your collection`); }
    } catch (e) { toast((e as Error).message); }
    setTick((t) => t + 1);
  };

  return (
    <div class="panel gifts">
      {data.data.gifts.map((g) => {
        const forMe = g.to_user === me.id;
        const who = data.data!.people.get(forMe ? g.from_user : g.to_user) ?? 'Someone';
        const what = `${g.quantity > 1 ? `${g.quantity}× ` : ''}${g.name}${g.number ? ` #${g.number}` : ''}`;
        return (
          <div class="gift-row" key={g.id}>
            <span>{forMe ? `${who} wants to give you ${what}` : `Waiting for ${who} to accept ${what}`}</span>
            {forMe ? (
              <span class="gift-actions"><button class="btn sm primary" onClick={() => answer(g, 'accepted')}>Accept</button><button class="btn sm" onClick={() => answer(g, 'declined')}>No thanks</button></span>
            ) : <button class="btn sm" onClick={() => answer(g, 'cancelled')}>Cancel</button>}
          </div>
        );
      })}
    </div>
  );
}

/** "Give this to …" for a card you hold. Shows nothing signed out or when nobody shares their collection. */
export function GiveCard({ holdingId, quantity, onDone }: { holdingId: string; quantity: number; onDone: () => void }) {
  const me = accountsEnabled ? currentUser() : null;
  const people = useAsync(async () => (me ? (await traders()).filter((t) => t.share_collection && t.user_id !== me.id) : []), [me?.id]);
  const [copies, setCopies] = useState(1);
  if (!people.data?.length) return null;

  const give = async (to: string) => {
    const who = displayName(people.data!.find((t) => t.user_id === to));
    if (!confirm(`Give ${copies > 1 ? `${copies} copies` : 'this card'} to ${who}? It moves when they accept, with what you paid.`)) return;
    try {
      await syncNow(); // the card has to be in your account first
      await rpc('give_card', { holding: holdingId, recipient: to, copies });
      toast(`Sent. It moves when ${who} accepts.`);
      onDone();
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <>
      {quantity > 1 && <Field label={`Copies to give (of ${quantity})`}>
        <input class="input num" type="number" min={1} max={quantity} value={copies} onInput={(e) => setCopies(Math.min(quantity, Math.max(1, Number((e.target as HTMLInputElement).value) || 1)))} />
      </Field>}
      <Field label="Give to">
        <select class="select" style={{ height: 38 }} value="" onChange={(e) => { const el = e.target as HTMLSelectElement; const to = el.value; el.value = ''; if (to) give(to); }}>
          <option value="">Choose who…</option>
          {people.data.map((t) => <option value={t.user_id}>{displayName(t)}</option>)}
        </select>
      </Field>
    </>
  );
}
