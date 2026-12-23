import { useEffect, useState } from 'preact/hooks';
import { Link } from '../lib/router';
import { ago, othersImage } from '../lib/format';
import { findCollectors, collectorName, type Collector } from '../lib/share';
import { accountsEnabled } from '../lib/supabase';
import { useAccount } from '../components/Account';
import { ShareSheet } from '../components/ShareSheet';
import { Empty, SkRows } from '../components/ui';
import { Thumb } from '../components/Thumb';
import { IconPeople, IconSearch } from '../components/icons';
import { Header } from './shared';

const PAGE = 30;

/** Everyone who chose to list their collection: search by name, open one to look through it. */
export function CollectorsPage() {
  const user = useAccount();
  const [q, setQ] = useState('');
  const [list, setList] = useState<Collector[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listing, setListing] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => { document.title = 'Collectors · Comps'; }, []);
  useEffect(() => {
    if (!user) return;
    let live = true;
    setBusy(true);
    const t = setTimeout(() => {
      findCollectors(q, 0, PAGE)
        .then((rows) => { if (live) { setList(rows); setMore(rows.length === PAGE); setError(''); } })
        .catch((e) => { if (live) { setList([]); setError((e as Error).message); } })
        .finally(() => live && setBusy(false));
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q, reload, user]);

  const loadMore = async () => {
    if (!list) return;
    setBusy(true);
    try {
      const rows = await findCollectors(q, list.length, PAGE);
      setList([...list, ...rows.filter((r) => !list.some((x) => x.token === r.token))]);
      setMore(rows.length === PAGE);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  if (!accountsEnabled) return <div class="page"><Header title="Collectors" /><Empty icon={<IconPeople size={26} />} title="Collectors isn't available here" /></div>;
  // Listing yourself means other collectors can find you, not that your card count is on the open
  // web. A share link still opens signed out: that one is the collector's own invitation.
  if (!user) {
    return (
      <div class="page">
        <Header title="Collectors"><span>Collectors who chose to be listed, and what they have.</span></Header>
        <Empty icon={<IconPeople size={26} />} title="Sign in to look through collectors" action={<Link class="btn primary" href="/settings#account">Sign in</Link>}>
          Who collects what stays between collectors. If someone sent you their share link, it opens without signing in.
        </Empty>
      </div>
    );
  }
  const missing = /function|schema cache|does not exist/i.test(error);

  return (
    <div class="page">
      <Header title="Collectors" actions={user ? <button class="btn" onClick={() => setListing(true)}>List my collection</button> : undefined}>
        <span>Look through other collectors’ cards. Everyone here chose to be listed.</span>
      </Header>
      <div class="toolbar">
        <div class="input-wrap tr-search wide"><span class="prefix"><IconSearch size={14} /></span>
          <input class="input sm" type="search" placeholder="Search by name, @handle or area" value={q} aria-label="Search collectors"
            onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
      </div>
      {list === null ? <SkRows n={5} /> : missing ? (
        <Empty icon={<IconPeople size={26} />} title="Collectors isn’t available yet">Check back soon.</Empty>
      ) : error && !list.length ? (
        <Empty icon={<IconPeople size={26} />} title="Couldn’t load collectors">Check your connection and try again.</Empty>
      ) : !list.length ? (
        <Empty icon={<IconPeople size={26} />} title={q ? 'Nobody by that name' : 'Nobody’s listed yet'}
          action={user && !q ? <button class="btn primary" onClick={() => setListing(true)}>List my collection</button> : undefined}>
          {q ? 'Try their @handle, or ask them to send you their link.' : 'Be the first: make your share link and turn on “Show me in Collectors”.'}
        </Empty>
      ) : (
        <>
          <div class="collectors">
            {list.map((c) => <CollectorTile key={c.token} c={c} />)}
          </div>
          {more && <div class="tr-more"><button class="btn" disabled={busy} onClick={loadMore}>{busy ? 'Loading…' : 'Show more'}</button></div>}
        </>
      )}
      {listing && <ShareSheet onClose={() => { setListing(false); setReload((n) => n + 1); }} />}
    </div>
  );
}

function CollectorTile({ c }: { c: Collector }) {
  const name = collectorName(c);
  const sub = [c.title && c.handle ? `@${c.handle}` : null, c.area].filter(Boolean).join(' · ');
  return (
    <Link class="collector" href={`/s/${c.token}`}>
      <div class="collector-fan" aria-hidden="true">
        {c.preview.length ? c.preview.map((img, i) => (
          <span class="collector-card" style={{ '--i': i, '--n': c.preview.length }} key={i}>
            <Thumb size="md" card={{ id: `${c.token}-${i}`, name, game: 'pokemon', image: othersImage(null, img) }} />
          </span>
        )) : <span class="collector-avatar big">{name.replace(/^@/, '').slice(0, 1).toUpperCase()}</span>}
      </div>
      <div class="collector-who">
        <span class="collector-avatar">{name.replace(/^@/, '').slice(0, 1).toUpperCase()}</span>
        <div class="collector-text">
          <b>{name}</b>
          {sub && <span class="muted">{sub}</span>}
        </div>
      </div>
      <div class="collector-facts muted">
        <span><b class="num">{c.cards.toLocaleString()}</b> card{c.cards === 1 ? '' : 's'}</span>
        {c.graded > 0 && <span><b class="num">{c.graded.toLocaleString()}</b> graded</span>}
        {c.trader && <span class="collector-trader">Trades</span>}
        {c.updated_at && <span>active {ago(c.updated_at)}</span>}
      </div>
    </Link>
  );
}
