import { useState } from 'preact/hooks';
import { Link, navigate } from '../lib/router';
import { money } from '../lib/format';
import type { Card } from '../lib/types';
import { myProfile, traders as loadTraders, traderByHandle, tradersById, matches as loadMatches, listOf, listCounts, whoHas, addToList, sharedCollection, sideTotal, type Trader, type TradeCard, type ListCard, type Match } from '../lib/trade';
import { useAccount } from '../components/Account';
import { openPalette } from '../components/Palette';
import { Segmented, Empty, SkRows, toast } from '../components/ui';
import { IconTrade, IconPlus, IconSearch, IconChevron, IconBack } from '../components/icons';
import { useAsync, Avatar, CardTile, fromCatalog, sameCard, displayName, useReload, withValues } from './tradeShared';
import { Composer } from './TradeOffers';

/** Other collectors, and one collector’s page.
 *
 * Split out of Trade.tsx, which had grown to 791 lines. The code is unchanged.
 */

export function TradersTab({ me, reload }: { me: Trader; reload: number }) {
  const all = useAsync(async () => {
    const [list, counts, m] = await Promise.all([loadTraders(), listCounts(), loadMatches().catch(() => [] as Match[])]);
    return { list: list.filter((t) => t.user_id !== me.user_id), counts, matches: new Map(m.map((x) => [x.user_id, x])) };
  }, [reload]);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<{ card: Card; rows: ListCard[]; traders: Map<string, Trader> } | null>(null);

  const find = () => openPalette({
    placeholder: 'Find a card: who has it for trade?',
    onPick: async (card) => {
      try {
        const rows = (await whoHas(card.id)).filter((r) => r.user_id !== me.user_id);
        const ts = await tradersById([...new Set(rows.map((r) => r.user_id))]);
        setFound({ card, rows, traders: new Map(ts.map((t) => [t.user_id, t])) });
      } catch (e) { toast((e as Error).message); }
    },
  });

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (all.data?.list ?? []).filter((t) => words.every((w) => `${t.handle} ${t.name ?? ''} ${t.area ?? ''}`.toLowerCase().includes(w)));
  const matched = shown.filter((t) => all.data?.matches.has(t.user_id))
    .sort((a, b) => { const x = all.data!.matches.get(a.user_id)!, y = all.data!.matches.get(b.user_id)!; return (y.they_have + y.they_want) - (x.they_have + x.they_want); });
  const rest = shown.filter((t) => !all.data?.matches.has(t.user_id));

  return (
    <>
      <div class="toolbar">
        <button class="btn primary" onClick={find}><IconSearch size={16} />Find a card</button>
        <span class="spacer" />
        <div class="input-wrap tr-search">
          <span class="prefix"><IconSearch size={14} /></span>
          <input class="input sm" type="search" placeholder="Find a trader" value={search} onInput={(e) => setSearch((e.target as HTMLInputElement).value)} aria-label="Find a trader" />
        </div>
      </div>

      {found && (
        <section class="section tr-found">
          <div class="section-head">
            <h2>Who has {found.card.name}</h2>
            <button class="btn sm" onClick={() => setFound(null)}>Clear</button>
          </div>
          {!found.rows.length && <p class="muted">Nobody has it on their trade list yet. Add it to your wants and you’ll show up in their matches.</p>}
          <div class="tr-people">
            {found.rows.map((r) => {
              const t = found.traders.get(r.user_id);
              return t && (
                <Link class="tr-person" href={`/trade/u/${t.handle}`} key={r.id}>
                  <Avatar t={t} />
                  <span class="tr-person-main"><b>{displayName(t)}</b><span class="muted">@{t.handle}{t.area ? ` · ${t.area}` : ''}</span></span>
                  <span class="tr-person-note">{[r.variant === 'sealed' ? 'Sealed' : r.grader ? `${r.grader} ${r.grade}` : r.condition, r.quantity > 1 ? `×${r.quantity}` : ''].filter(Boolean).join(' · ')}</span>
                  <IconChevron size={15} />
                </Link>
              );
            })}
          </div>
          {!found.rows.length && <button class="btn" onClick={async () => { await addToList('want', [fromCatalog(found.card)]); toast('Added to your wants'); }}><IconPlus size={15} />Add to my wants</button>}
        </section>
      )}

      {all.loading && !all.data && <SkRows n={5} />}
      {all.error && !all.data && <Empty title="Couldn't load traders">{all.error}</Empty>}

      {matched.length > 0 && (
        <section class="section">
          <div class="section-head"><h2>Good matches</h2><span class="muted">Have what you want, or want what you have</span></div>
          <div class="tr-people">{matched.map((t) => <PersonRow t={t} counts={all.data!.counts.get(t.user_id)} match={all.data!.matches.get(t.user_id)} key={t.user_id} />)}</div>
        </section>
      )}
      {all.data && (
        <section class="section">
          <div class="section-head"><h2>{matched.length ? 'Everyone else' : 'Traders'}</h2><span class="muted">{rest.length}</span></div>
          {!rest.length && !matched.length && (
            <Empty icon={<IconTrade size={26} />} title={search ? 'No trader by that name' : 'No other traders yet'}>
              {search ? 'Try another name.' : 'Share the site with friends; once they set up a trading profile they show up here.'}
            </Empty>
          )}
          <div class="tr-people">{rest.map((t) => <PersonRow t={t} counts={all.data!.counts.get(t.user_id)} key={t.user_id} />)}</div>
        </section>
      )}
    </>
  );
}

function PersonRow({ t, counts, match }: { t: Trader; counts?: { have: number; want: number }; match?: Match }) {
  return (
    <Link class="tr-person" href={`/trade/u/${t.handle}`}>
      <Avatar t={t} />
      <span class="tr-person-main">
        <b>{displayName(t)}</b>
        <span class="muted">@{t.handle}{t.area ? ` · ${t.area}` : ''}</span>
        {match && <span class="tr-match">{[match.they_have && `Has ${match.they_have} you want`, match.they_want && `Wants ${match.they_want} you have`].filter(Boolean).join(' · ')}</span>}
      </span>
      <span class="tr-person-note">
        {counts?.have ? `${counts.have} for trade` : t.share_collection ? 'Collection shared' : ''}
        {counts?.want ? <span class="muted"> · {counts.want} wanted</span> : null}
      </span>
      <IconChevron size={15} />
    </Link>
  );
}


export function TraderPage({ handle }: { handle: string }) {
  const user = useAccount();
  const reload = useReload();
  const me = useAsync(() => (user ? myProfile() : Promise.resolve(null)), [user?.id, reload]);
  const t = useAsync(() => (user ? traderByHandle(handle) : Promise.resolve(null)), [handle, user?.id, reload]);
  const lists = useAsync(async () => {
    if (!t.data) return null;
    const [list, coll] = await Promise.all([listOf(t.data.user_id), t.data.share_collection ? sharedCollection(t.data.user_id).catch(() => []) : Promise.resolve([] as TradeCard[])]);
    const mine = me.data ? await listOf(me.data.user_id).catch(() => []) : [];
    const haves = await withValues(list.filter((c) => c.kind === 'have'));
    const wants = await withValues(list.filter((c) => c.kind === 'want'));
    const collection = await withValues(coll.map((c) => ({ ...c, holding_id: undefined, id: undefined })));
    return { haves, wants, collection, myWants: new Set(mine.filter((c) => c.kind === 'want').map((c) => c.card_id)), myHaves: new Set(mine.filter((c) => c.kind === 'have').map((c) => c.card_id)) };
  }, [t.data?.user_id, me.data?.user_id, reload]);
  const [tab, setTab] = useState<'have' | 'want' | 'collection'>('have');
  const [picked, setPicked] = useState<TradeCard[]>([]);
  const [composing, setComposing] = useState(false);

  if (!user) return <div class="page"><Empty title="Sign in to see traders" action={<Link class="btn primary" href="/settings#account">Sign in</Link>} /></div>;
  if (t.loading && t.data === undefined) return <div class="page"><SkRows n={5} /></div>;
  if (!t.data) return <div class="page"><Empty icon={<IconTrade size={26} />} title={`No trader called @${handle}`} action={<Link class="btn" href="/trade">All traders</Link>} /></div>;
  const trader = t.data;
  const isMe = me.data?.user_id === trader.user_id;
  const shown = tab === 'have' ? lists.data?.haves : tab === 'want' ? lists.data?.wants : lists.data?.collection;
  const toggle = (c: TradeCard) => setPicked((p) => (p.some((x) => sameCard(x, c)) ? p.filter((x) => !sameCard(x, c)) : [...p, { ...c, quantity: 1 }]));

  return (
    <div class="page">
      <button class="btn sm card-back" onClick={() => navigate('/trade')}><IconBack size={16} />Traders</button>
      <header class="tr-profile">
        <Avatar t={trader} size={64} />
        <div>
          <h1>{displayName(trader)}</h1>
          <div class="muted">@{trader.handle}{trader.area ? ` · ${trader.area}` : ''} · trading since {new Date(trader.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</div>
          {trader.bio && <p class="tr-bio">{trader.bio}</p>}
        </div>
      </header>

      <div class="toolbar">
        <Segmented value={tab} label="Cards" onChange={setTab} options={[
          { value: 'have', label: 'For trade', count: lists.data?.haves.length },
          { value: 'want', label: 'Wants', count: lists.data?.wants.length },
          ...(trader.share_collection ? [{ value: 'collection' as const, label: 'Collection', count: lists.data?.collection.length }] : []),
        ]} />
      </div>
      {tab !== 'want' && !isMe && <p class="section-note">Tap the cards you’d like, then make an offer. You can also ask for any card, or offer cash.</p>}
      {tab === 'want' && !isMe && <p class="section-note">Cards they’re looking for. The ones marked “On your list” are on your trade list.</p>}

      {lists.loading && !lists.data && <SkRows n={4} />}
      {lists.data && !shown?.length && <Empty icon={<IconTrade size={26} />} title={tab === 'want' ? 'No wants listed' : 'Nothing listed here'}>{!isMe && 'You can still make an offer and ask for any card.'}</Empty>}
      <div class="tr-grid">
        {(shown ?? []).map((c, i) => (
          <CardTile key={(c.id ?? '') + i} c={c}
            picked={tab !== 'want' && picked.some((x) => sameCard(x, c))}
            onPick={tab !== 'want' && !isMe ? () => toggle(c) : undefined}
            badge={tab === 'want' ? (lists.data!.myHaves.has(c.card_id) ? 'On your list' : undefined) : lists.data!.myWants.has(c.card_id) ? 'You want' : undefined} />
        ))}
      </div>

      {!isMe && me.data && (
        <div class="tr-offerbar">
          <span>{picked.length ? <><b>{picked.length}</b> card{picked.length === 1 ? '' : 's'} picked · <span class="num">{money(sideTotal(picked))}</span></> : 'Pick cards, or start an offer'}</span>
          {picked.length > 0 && <button class="btn sm" onClick={() => setPicked([])}>Clear</button>}
          <button class="btn primary" onClick={() => setComposing(true)}>Make an offer</button>
        </div>
      )}
      {composing && me.data && (
        <Composer me={me.data} other={trader} initialGet={picked} theirCards={[...(lists.data?.haves ?? []), ...(lists.data?.collection ?? [])]}
          onClose={() => setComposing(false)} onSent={() => { setPicked([]); navigate('/trade?tab=offers'); }} />
      )}
    </div>
  );
}
