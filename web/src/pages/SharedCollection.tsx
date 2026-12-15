import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Link, setHero } from '../lib/router';
import { money, cardHref, cardApi, ago, othersImage } from '../lib/format';
import { sharedProfile, sharedCards, sharedTrade, withValues, appUrl, shareUrl, type SharedProfile, type SharedCard, type SharedTradeCard } from '../lib/share';
import { accountsEnabled } from '../lib/supabase';
import { useAccount } from '../components/Account';
import { Thumb } from '../components/Thumb';
import { Segmented, Empty, SkRows, GradeBadge, toast, JumboBadge } from '../components/ui';
import { IconSearch, IconGrid, IconList, IconShare, IconTrade, IconStack } from '../components/icons';

type Card = SharedCard & { value: number | null };
type Sort = 'value' | 'name' | 'number' | 'recent';
type Tab = 'collection' | 'have' | 'want';
const PAGE = 120;

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Every word has to appear in the card's name, set, number or grade. */
function matches(c: { name: string; set_name: string | null; number: string | null; grader: string | null; grade: string | null }, words: string[]) {
  const n = (c.number ?? '').toLowerCase();
  const hay = fold(`${c.name} ${c.set_name ?? ''} ${n} #${n} ${n.replace(/^0+/, '')} ${c.grader ?? ''} ${c.grade ?? ''} ${c.grader ? 'graded' : 'raw'}`);
  return words.every((w) => hay.includes(w));
}
const numberOrder = (a: { set_name: string | null; number: string | null; name: string }, b: typeof a) =>
  (a.set_name ?? '').localeCompare(b.set_name ?? '') || (parseInt((a.number ?? '').replace(/\D+/g, ''), 10) || 0) - (parseInt((b.number ?? '').replace(/\D+/g, ''), 10) || 0) || a.name.localeCompare(b.name);
const thumb = (c: { card_id: string; name: string; image: string | null; set_name: string | null; number: string | null }) =>
  ({ id: c.card_id, name: c.name, game: 'pokemon' as const, image: othersImage(c.card_id, c.image), set: c.set_name, number: c.number });
const ownerName = (p: SharedProfile) => p.title || p.name || (p.handle ? `@${p.handle}` : 'A collector');
/** iPhone or iPad (an iPad's Safari says it's a Mac, but has a touch screen). */
const isPhone = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** On an iPhone, open the link in the app straight away. If the app doesn't open (not installed,
 *  or the question was turned down), that's remembered and the page stays, with its button. */
const APP_PREF = 'comps.openInApp';
function tryApp(token: string) {
  let pref: string | null = null;
  try { pref = localStorage.getItem(APP_PREF); } catch { /* private mode */ }
  if (pref === 'no' || new URLSearchParams(location.search).has('web')) return;
  let left = false;
  const away = () => { if (document.visibilityState === 'hidden') left = true; };
  document.addEventListener('visibilitychange', away);
  setTimeout(() => {
    document.removeEventListener('visibilitychange', away);
    try { localStorage.setItem(APP_PREF, left ? 'yes' : 'no'); } catch { /* private mode */ }
  }, 2500);
  location.href = appUrl(token);
}

/** Someone's collection from a link they sent: no account needed. */
export function SharedPage({ token }: { token: string }) {
  const user = useAccount();
  const [profile, setProfile] = useState<SharedProfile | null | undefined>(undefined);
  const [cards, setCards] = useState<Card[] | null>(null);
  const [trade, setTrade] = useState<(SharedTradeCard & { value: number | null })[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('collection');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'raw' | 'graded'>('all');
  const [sort, setSort] = useState<Sort>('value');
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [limit, setLimit] = useState(PAGE);
  const more = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const p = await sharedProfile(token);
        if (!live) return;
        setProfile(p);
        if (!p) return;
        if (!p.show_values) setSort('name');
        const [list, tradeList] = await Promise.all([sharedCards(token), p.show_trade ? sharedTrade(token) : Promise.resolve([])]);
        const valued = p.show_values ? await withValues(list) : list.map((c) => ({ ...c, value: null }));
        const tradeValued = p.show_values ? await withValues(tradeList.map((c) => ({ ...c, custom_value: null }))) : tradeList.map((c) => ({ ...c, value: null }));
        if (!live) return;
        setCards(valued);
        setTrade(tradeValued);
      } catch (e) {
        if (live) { setError((e as Error).message); setProfile((p) => p ?? null); }
      }
    })();
    return () => { live = false; };
  }, [token]);

  useEffect(() => { document.title = profile ? `${ownerName(profile)} · Comps` : 'Shared collection · Comps'; }, [profile]);
  // Only for a link that works, so a dead link doesn't open the app to say so.
  useEffect(() => { if (profile && isPhone()) tryApp(token); }, [Boolean(profile), token]);

  const words = fold(query).split(/\s+/).filter(Boolean);
  const source: { list: (Card | (SharedTradeCard & { value: number | null }))[] } = {
    list: tab === 'collection' ? (cards ?? []) : trade.filter((c) => c.kind === tab),
  };
  const shown = useMemo(() => {
    let xs = source.list;
    if (filter !== 'all') xs = xs.filter((c) => Boolean(c.grader) === (filter === 'graded'));
    if (words.length) xs = xs.filter((c) => matches(c, words));
    const by: Record<Sort, (a: any, b: any) => number> = {
      value: (a, b) => (b.value ?? -1) * b.quantity - (a.value ?? -1) * a.quantity || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
      number: numberOrder,
      recent: (a, b) => (b.added_at ?? 0) - (a.added_at ?? 0),
    };
    return [...xs].sort(by[sort]);
  }, [cards, trade, tab, filter, sort, query]);
  useEffect(() => setLimit(PAGE), [tab, filter, sort, query, layout]);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((n) => n + PAGE); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [shown.length > limit, layout]);

  const total = useMemo(() => (cards ?? []).reduce((n, c) => n + (c.value ?? 0) * c.quantity, 0), [cards]);
  const foundValue = shown.reduce((n, c) => n + (c.value ?? 0) * c.quantity, 0);
  const foundCount = shown.reduce((n, c) => n + c.quantity, 0);
  const haves = trade.filter((c) => c.kind === 'have').length;
  const wants = trade.filter((c) => c.kind === 'want').length;

  if (!accountsEnabled) return <div class="page"><Empty icon={<IconShare size={26} />} title="Shared collections aren't available here" /></div>;
  if (profile === undefined) return <div class="page"><SkRows n={8} /></div>;
  if (!profile) {
    return (
      <div class="page">
        <Empty icon={<IconShare size={26} />} title={error ? "Couldn't open this collection" : 'This link no longer works'}
          action={<Link class="btn primary" href="/">Go to Comps</Link>}>
          {error ? 'Check your connection and try again.' : 'The collector stopped sharing it or made a new link. Ask them to send the new one.'}
        </Empty>
      </div>
    );
  }

  const name = ownerName(profile);
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareUrl(token)); toast('Link copied'); } catch { toast(shareUrl(token)); }
  };

  return (
    <div class="page shared">
      <header class="shared-head">
        <span class="shared-avatar" aria-hidden="true">{name.replace(/^@/, '').slice(0, 1).toUpperCase()}</span>
        <div class="shared-who">
          <div class="shared-kicker">Shared collection</div>
          <h1>{name}</h1>
          <div class="muted">{[profile.title && profile.handle ? `@${profile.handle}` : null, profile.area, profile.updated_at ? `updated ${ago(profile.updated_at)}` : null].filter(Boolean).join(' · ')}</div>
        </div>
        <div class="shared-actions">
          {isPhone() && <a class="btn primary" href={appUrl(token)} onClick={() => { try { localStorage.setItem(APP_PREF, 'yes'); } catch { /* private mode */ } }}>Open in the app</a>}
          {profile.trader && profile.handle && user && <Link class="btn" href={`/trade/u/${profile.handle}`}><IconTrade size={16} />Make an offer</Link>}
          <button class="btn" onClick={copy}>Copy link</button>
        </div>
      </header>

      <div class="ms-stats shared-stats">
        {profile.show_values && <div class="ms-stat"><span>Value</span><b class="num">{cards ? money(total, { whole: total >= 1000 }) : '…'}</b><small>today’s market prices</small></div>}
        <div class="ms-stat"><span>Cards</span><b class="num">{profile.cards.toLocaleString()}</b></div>
        <div class="ms-stat"><span>Unique</span><b class="num">{profile.unique.toLocaleString()}</b></div>
        <div class="ms-stat"><span>Graded</span><b class="num">{profile.graded.toLocaleString()}</b></div>
      </div>

      {profile.show_trade && (haves > 0 || wants > 0) && (
        <div class="toolbar">
          <Segmented value={tab} label="Show" onChange={setTab} options={[
            { value: 'collection', label: 'Collection', count: profile.unique },
            ...(haves ? [{ value: 'have' as const, label: 'For trade', count: haves }] : []),
            ...(wants ? [{ value: 'want' as const, label: 'Wants', count: wants }] : []),
          ]} />
        </div>
      )}

      <div class="toolbar coll-tools">
        <div class="input-wrap coll-search shared-search">
          <span class="prefix"><IconSearch size={14} /></span>
          <input class="input" type="search" placeholder={`Search ${name.replace(/^@/, '')}’s cards`} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} aria-label="Search these cards" />
        </div>
        <Segmented value={filter} onChange={setFilter} label="Filter" options={[{ value: 'all', label: 'All' }, { value: 'raw', label: 'Raw' }, { value: 'graded', label: 'Graded' }]} />
        <span class="spacer" />
        <select class="select" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)} aria-label="Sort">
          {profile.show_values && <option value="value">Value</option>}
          <option value="name">Name</option>
          <option value="number">Set &amp; number</option>
          {tab === 'collection' && <option value="recent">Recently added</option>}
        </select>
        <div class="layout-toggle" role="group" aria-label="Layout">
          <button class="btn icon sm" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} aria-label="List"><IconList size={16} /></button>
          <button class="btn icon sm" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} aria-label="Grid"><IconGrid size={16} /></button>
        </div>
      </div>

      {(query || filter !== 'all') && cards && (
        <div class="coll-found">{foundCount.toLocaleString()} card{foundCount === 1 ? '' : 's'} found{profile.show_values && foundValue > 0 ? ` · ${money(foundValue)}` : ''}</div>
      )}
      {!cards && <SkRows n={8} />}
      {cards && !shown.length && (
        <Empty icon={<IconStack size={26} />} title={query || filter !== 'all' ? 'No cards match' : tab === 'collection' ? 'No cards shared yet' : 'Nothing here'}>
          {query || filter !== 'all' ? 'Try fewer words, or the card number.' : ''}
        </Empty>
      )}

      {cards && (layout === 'grid' ? (
        <div class="coll-grid">
          {shown.slice(0, limit).map((c, i) => (
            <Link href={cardHref(c.card_id)} prefetchUrl={cardApi(c.card_id)} class="coll-tile" onClick={() => setHero(c.card_id)} key={(c as Card).id ?? `${c.card_id}${i}`}>
              <Thumb card={thumb(c)} size="lg" banner={c.language === 'zh' ? 'Chinese' : undefined} />
              <div class="coll-tile-name">{c.name}</div>
              <div class="coll-tile-meta">
                {c.value != null && <span class="row-value">{money(c.value * c.quantity)}</span>}
                {c.quantity > 1 && <span class="qty">×{c.quantity}</span>}
                {c.grader && <GradeBadge grader={c.grader} grade={c.grade} />}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div class="holdings">
          {shown.slice(0, limit).map((c, i) => (
            <Link href={cardHref(c.card_id)} prefetchUrl={cardApi(c.card_id)} class={`row shared-row ${i < PAGE ? 'enter' : ''}`} style={{ '--i': i }} onClick={() => setHero(c.card_id)} key={(c as Card).id ?? `${c.card_id}${i}`}>
              <Thumb card={thumb(c)} banner={c.language === 'zh' ? 'Chinese' : undefined} />
              <div class="row-main">
                <div class="row-title"><span class="t">{c.name}</span><JumboBadge set={c.set_name} />{c.language === 'zh' && <span class="lang-pill">Chinese</span>}{c.quantity > 1 && <span class="qty">×{c.quantity}</span>}</div>
                <div class="row-sub">{c.set_name}{c.number ? ` · #${c.number}` : ''}</div>
              </div>
              <GradeBadge grader={c.grader} grade={c.grade} condition={c.condition} />
              {profile.show_values && <div class="row-right"><div class="row-value">{c.value != null ? money(c.value * c.quantity) : '—'}</div>{c.quantity > 1 && c.value != null && <div class="row-meta">{money(c.value)} each</div>}</div>}
            </Link>
          ))}
        </div>
      ))}
      {cards && shown.length > limit && <div ref={more} class="coll-more muted">Showing {limit} of {shown.length}…</div>}

      <p class="shared-foot muted">
        {profile.show_values ? 'Values are today’s market prices (or the collector’s own value), worked out when you opened this page.' : 'The collector chose not to share values.'}
        {' '}<Link href="/">Track your own collection with Comps</Link>
      </p>
    </div>
  );
}
