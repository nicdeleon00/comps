import { useData, put, del, invalidate } from '../lib/api';
import { Link, setHero } from '../lib/router';
import { money, pct, cardHref, cardApi } from '../lib/format';
import type { Card } from '../lib/types';
import { Thumb } from '../components/Thumb';
import { CardSub } from '../components/Rows';
import { Delta, Empty, SkRows, toast, JumboBadge } from '../components/ui';
import { openPalette } from '../components/Palette';
import { IconPlus, IconStar, IconX, IconBell } from '../components/icons';
import { useAlertSetup } from '../components/PriceAlerts';
import { Header } from './shared';
import { SharedWishlists } from '../components/SharedWishlists';
import { useAccount } from '../components/Account';
import { accountsEnabled } from '../lib/supabase';

type Item = { card: Card; variant: string; variantLabel: string; target: number | null; bestAsk: number | null; hit: boolean; alert?: boolean; createdAt: number };

export function WatchlistPage() {
  const { data, loading } = useData<{ items: Item[] }>('/api/watchlist');
  const add = () => openPalette({
    placeholder: 'Find a card to watch',
    onPick: async (c) => { await put('/api/watchlist', { cardId: c.id }); invalidate('/api/'); toast(`Watching ${c.name}`); },
  });
  const remove = async (it: Item) => {
    await del(`/api/watchlist/${encodeURIComponent(it.card.id)}?variant=${encodeURIComponent(it.variant)}`);
    invalidate('/api/');
  };
  const items = data?.items ?? [];
  const hits = items.filter((i) => i.hit).length;
  const alerting = items.filter((i) => i.alert).length;
  const setup = useAlertSetup();
  const user = useAccount();

  return (
    <div class="page">
      <Header title="Watchlist" actions={<button class="btn primary" onClick={add}><IconPlus size={17} />Watch a card</button>}>
        {data && <span>{items.length} card{items.length === 1 ? '' : 's'}{hits ? ` · ${hits} at or under target` : ''} · scanned for live listings first</span>}
      </Header>
      {alerting > 0 && (!setup.signedIn || !setup.topic) && (
        <div class="panel watch-banner">
          {!setup.signedIn
            ? <><span>Alerts need an account. Sign in to be told when a card hits its target.</span><Link class="btn sm" href="/settings#account">Sign in</Link></>
            : <><span>Alerts are on for {alerting} card{alerting === 1 ? '' : 's'}, but nowhere to send them yet.</span><Link class="btn sm" href="/settings#alerts">Set up alerts</Link></>}
        </div>
      )}
      {loading && !data && <SkRows n={5} />}
      {data && !items.length && (
        <Empty icon={<IconStar size={26} />} title="Nothing watched yet" action={<button class="btn primary" onClick={add}>Find a card</button>}>
          Watch cards you want to buy. Set a target price and Comps can tell you when it gets there.
        </Empty>
      )}
      {items.map((it, i) => {
        const dist = it.target && it.card.price ? it.card.price / it.target - 1 : null;
        return (
          <div class="row watch-row enter" style={{ '--i': i }}>
            <Link href={cardHref(it.card.id)} prefetchUrl={cardApi(it.card.id)} class="holding-link" onClick={() => setHero(it.card.id)}>
              <Thumb card={it.card} />
              <div class="row-main">
                <div class="row-title"><span class="t">{it.card.name}</span><JumboBadge set={it.card.set} />{it.hit && <span class="badge accent">At target</span>}{it.alert && <span class="watch-bell"><IconBell size={14} /><span class="sr-only">Alert on</span></span>}</div>
                <CardSub c={it.card} extra={it.variantLabel} />
              </div>
            </Link>
            <div class="row-right w-target">
              <div class="row-value" style={{ fontSize: 14 }}>{it.target ? money(it.target) : '—'}</div>
              <div class="row-meta">{dist == null ? 'no target' : dist <= 0 ? 'under target' : `${pct(dist, { signed: false, digits: 0 })} above`}</div>
            </div>
            <div class="row-right">
              <div class="row-value">{money(it.card.price)}</div>
              <Delta value={it.card.change7d} />
            </div>
            <button class="btn icon sm" onClick={() => remove(it)} aria-label={`Stop watching ${it.card.name}`}><IconX size={15} /></button>
          </div>
        );
      })}
      {accountsEnabled && user && <SharedWishlists />}
    </div>
  );
}
