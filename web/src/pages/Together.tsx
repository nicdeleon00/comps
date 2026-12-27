import { useEffect, useMemo, useState } from 'preact/hooks';
import { useData } from '../lib/api';
import { Link } from '../lib/router';
import { money, cardHref, othersImage } from '../lib/format';
import type { Holding } from '../lib/types';
import { accountsEnabled } from '../lib/supabase';
import { useAccount } from '../components/Account';
import { traders, sharedCollection } from '../lib/trade';
import { slotsBySet, ownedMap, withOwned, progress, type CatalogIndex } from '../lib/masterset';
import { compare, count, type Copy, type Pair } from '../lib/together';
import { Segmented, Empty, SkRows } from '../components/ui';
import { Thumb } from '../components/Thumb';
import { IconPeople } from '../components/icons';
import { Header } from './shared';
import { useAsync, withValues, displayName } from './tradeShared';

type Side = Copy & { name: string; setName: string | null; number: string | null; image: string | null; total: number | null };
type Tab = 'both' | 'onlyMine' | 'onlyTheirs' | 'sets';
const WHO = 'comps.togetherWith';
const PAGE = 200;

const sum = (xs: Side[]) => xs.reduce((n, c) => n + (c.total ?? 0), 0);

/** What we have between us: your collection next to one other collector's, and the sets you're filling together. */
export function TogetherPage() {
  const user = useAccount();
  const people = useAsync(async () => (user ? (await traders()).filter((t) => t.share_collection && t.user_id !== user.id) : []), [user?.id]);
  const [picked, setPicked] = useState(() => { try { return localStorage.getItem(WHO) ?? ''; } catch { return ''; } });
  const them = people.data?.find((t) => t.user_id === picked) ?? people.data?.[0] ?? null;
  const pick = (id: string) => { setPicked(id); try { localStorage.setItem(WHO, id); } catch {} };

  const col = useData<{ items: Holding[] }>('/api/collection?days=90&binder=all');
  const idx = useData<CatalogIndex>('/api/index');
  const theirs = useAsync(async () => (them ? withValues(await sharedCollection(them.user_id)) : null), [them?.user_id]);
  const [tab, setTab] = useState<Tab>('both');
  useEffect(() => { document.title = 'Together · Comps'; }, []);

  const mine: Side[] = useMemo(() => (col.data?.items ?? []).map((h) => ({ cardId: h.cardId, variant: h.variantResolved ?? h.variant, grader: h.grader, grade: h.grade, language: h.language, quantity: h.quantity, name: h.name, setName: h.setName, number: h.number, image: h.imageUrl ?? h.image, total: h.total })), [col.data]);
  const other: Side[] = useMemo(() => {
    // A copy saved without a printing counts as the card's regular one, like your own.
    const regular = new Map((idx.data?.cards ?? []).map((r) => [`tcg:${r[0]}`, (r[6].find((v) => !/^1stEdition/i.test(v[0])) ?? r[6][0])?.[0] ?? null]));
    return (theirs.data ?? []).map((c) => ({ cardId: c.card_id, variant: c.variant ?? regular.get(c.card_id) ?? null, grader: c.grader, grade: c.grade, language: c.language, quantity: c.quantity, name: c.name, setName: c.set_name ?? null, number: c.number ?? null, image: othersImage(c.card_id, c.image), total: c.value != null ? c.value * c.quantity : null }));
  }, [theirs.data, idx.data]);
  const split = useMemo(() => compare(mine, other), [mine, other]);

  const bySet = useMemo(() => (idx.data ? slotsBySet(idx.data) : null), [idx.data]);
  // Sets either of you has started, closest to done between you first ("base": one of each card).
  const sets = useMemo(() => {
    if (!bySet || !idx.data) return [];
    const have = (xs: Side[]) => ownedMap(xs.map((c) => ({ cardId: c.cardId, variantResolved: c.variant, quantity: c.quantity, language: c.language })));
    const a = have(mine), b = have(other), both = have([...mine, ...other]);
    return [...bySet].flatMap(([id, slots]) => {
      const all = progress(withOwned(slots, both), 'base');
      if (!all.owned) return [];
      return [{ id, name: idx.data!.sets[id]?.[0] ?? id, all, you: progress(withOwned(slots, a), 'base').owned, them: progress(withOwned(slots, b), 'base').owned }];
    }).sort((x, y) => y.all.owned / y.all.total - x.all.owned / x.all.total).slice(0, 40);
  }, [bySet, mine, other]);

  // Signed out, the page still says where you are — every other top-level screen keeps its title here.
  if (!accountsEnabled || !user) return (
    <div class="page">
      <Header title="Together"><span>Your cards next to another collector’s. Each copy stays its owner’s.</span></Header>
      <Empty icon={<IconPeople size={26} />} title="Sign in to see collections together" action={<Link class="btn primary" href="/settings#account">Sign in</Link>} />
    </div>
  );
  const name = displayName(them);
  const loading = people.loading || theirs.loading || !col.data || !idx.data;
  const rows: Pair<Side>[] = tab === 'sets' ? [] : split[tab];

  return (
    <div class="page">
      <Header title="Together"><span>Your cards next to another collector’s. Each copy stays its owner’s.</span></Header>
      {people.error && <Empty title="Couldn't load collectors">Check your connection and try again.</Empty>}
      {people.data && !them && <Empty icon={<IconPeople size={26} />} title="Nobody is sharing a collection yet" action={<Link class="btn" href="/trade">Open Trade</Link>}>Ask the person you collect with to turn on “share my collection” in their trading profile.</Empty>}
      {them && (
        <>
          {people.data!.length > 1 && (
            <div class="toolbar">
              <select class="select" aria-label="Compare with" value={them.user_id} onChange={(e) => pick((e.target as HTMLSelectElement).value)}>
                {people.data!.map((t) => <option value={t.user_id}>{displayName(t)}</option>)}
              </select>
            </div>
          )}
          {theirs.error ? <Empty title="Couldn't load their collection">{theirs.error}</Empty> : loading ? <SkRows n={6} /> : (
            <>
              <div class="stat-tiles together-tiles">
                <div class="stat-tile"><b class="num">{money(sum(mine))}</b><span>You · {count(mine).toLocaleString()} cards</span></div>
                <div class="stat-tile"><b class="num">{money(sum(other))}</b><span>{name} · {count(other).toLocaleString()} cards</span></div>
                <div class="stat-tile"><b class="num">{money(sum(mine) + sum(other))}</b><span>Together</span></div>
              </div>
              <div class="scroll-chips">
                <Segmented scroll label="Show" value={tab} onChange={setTab} options={[
                  { value: 'both', label: 'Both have', count: split.both.length },
                  { value: 'onlyMine', label: 'Only you', count: split.onlyMine.length },
                  { value: 'onlyTheirs', label: `Only ${name}`, count: split.onlyTheirs.length },
                  { value: 'sets', label: 'Sets', count: sets.length },
                ]} />
              </div>
              {tab === 'sets' ? (
                <div class="list">
                  {sets.map((s) => (
                    <Link class="row together-set" href={`/mastersets/${s.id}`} key={s.id}>
                      <div class="row-main">
                        <div class="row-title ellipsis">{s.name}</div>
                        <div class="row-sub">You {s.you} · {name} {s.them} · {s.all.owned === s.all.total ? 'complete between you' : `${s.all.total - s.all.owned} to go`}</div>
                      </div>
                      <div class="row-right"><div class="row-value num">{s.all.owned}/{s.all.total}</div></div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div class="list">
                  {[...rows].sort((a, b) => sum([...b.mine, ...b.theirs]) - sum([...a.mine, ...a.theirs])).slice(0, PAGE).map((p) => {
                    const c = p.mine[0] ?? p.theirs[0];
                    return (
                      <Link class="row together-row" href={cardHref(c.cardId)} key={p.key}>
                        <Thumb card={{ id: c.cardId, name: c.name, game: 'pokemon', image: c.image, set: c.setName, number: c.number }} />
                        <div class="row-main">
                          <div class="row-title ellipsis">{c.name}</div>
                          <div class="row-sub">{[c.setName, c.number && `#${c.number}`, c.grader && `${c.grader} ${c.grade}`].filter(Boolean).join(' · ')}</div>
                          <div class="row-meta left">{[p.mine.length && `You have ${count(p.mine)}`, p.theirs.length && `${name} has ${count(p.theirs)}`].filter(Boolean).join(' · ')}</div>
                        </div>
                        <div class="row-right"><div class="row-value">{money((p.mine[0] ?? p.theirs[0]).total)}</div></div>
                      </Link>
                    );
                  })}
                  {!rows.length && <Empty title="Nothing here yet" />}
                  {rows.length > PAGE && <p class="muted ms-note">The {PAGE} most valuable of {rows.length.toLocaleString()} are shown.</p>}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
