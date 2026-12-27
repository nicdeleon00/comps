import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { usePaged } from '../lib/paging';
import { useData, patch, post, invalidate, STATIC } from '../lib/api';
import { Link, setHero } from '../lib/router';
import { money, pct, signedMoney, shortDate, GAME_LABEL, cardHref, cardApi } from '../lib/format';
import type { Holding, CollectionSummary, Game } from '../lib/types';
import { Thumb } from '../components/Thumb';
import { AreaChart, type Pt } from '../components/Chart';
import { Segmented, Delta, Counter, GradeBadge, Empty, SkRows, toast, JumboBadge, Sheet } from '../components/ui';
import { HoldingSheet } from '../components/HoldingSheet';
import { openPalette } from '../components/Palette';
import { IconPlus, IconStack, IconPencil, IconHistory, IconDownload, IconUpload, IconSearch, IconGrid, IconList, IconShare, IconPeople, IconTag, IconTrade, IconChevron } from '../components/icons';
import { ShareSheet } from '../components/ShareSheet';
import { GiftsWaiting } from '../components/Gifts';
import { downloadBackup } from '../lib/backup';
import { ImportSheet } from '../components/ImportSheet';
import { BinderChips, BinderSheet } from '../components/Binders';
import { useBinders, lastBinder } from '../lib/binders';
import { PaidSheet } from '../components/PaidSheet';
import { saleList } from '../lib/saleList';
import { profitOf, missingPaid } from '../lib/profit';
import { duplicateIds, movers, splitPaid } from '../lib/sellerTools';
import { Header } from './shared';
import { useAccount } from '../components/Account';
import { accountsEnabled } from '../lib/supabase';

type Res = { items: Holding[]; summary: CollectionSummary };

type MenuItem = { icon: ComponentChildren; label: string; desc: string; href?: string; onClick?: () => void; disabled?: boolean };

/**
 * Everything around the collection that isn't "add a card": importing, backups, the two records,
 * the two tools and the three things involving other people. In the header these were nine ghost
 * buttons of equal weight, which on a phone pushed the collection itself below three rows of
 * chrome. Grouped, you find one by what sort of thing it is instead of reading all nine.
 */
function MoreSheet({ groups, onClose }: { groups: { label: string; items: MenuItem[] }[]; onClose: () => void }) {
  return (
    <Sheet title="More" onClose={onClose}>
      <div class="sheet-body menu-list">
        {groups.map((g) => (
          <div key={g.label}>
            <div class="nav-label">{g.label}</div>
            {g.items.map((it) => {
              const inner = <>
                {it.icon}
                <div class="menu-main"><b>{it.label}</b><span>{it.desc}</span></div>
                <IconChevron size={16} />
              </>;
              return it.href
                ? <Link class="menu-row" href={it.href} key={it.label} onClick={onClose}>{inner}</Link>
                : <button type="button" class="menu-row" key={it.label} disabled={it.disabled}
                    onClick={() => { onClose(); it.onClick?.(); }}>{inner}</button>;
            })}
          </div>
        ))}
      </div>
    </Sheet>
  );
}
const GAMES: Game[] = ['pokemon', 'mtg', 'yugioh', 'sports', 'other'];
type Sort = 'value' | 'profit' | 'recent' | 'name' | 'number';
type Layout = 'list' | 'grid';
/** Rows drawn at first and added each time the end of the list comes into view (a big collection stays quick). */
const PAGE = 80;

/** Every word has to appear in the card's name, set, number, grade or printing (the same rule as the iPhone app). */
function matches(h: Holding, words: string[]) {
  const number = (h.number ?? '').toLowerCase();
  const hay = [h.name, h.setName ?? '', number, `#${number}`, number.replace(/^0+/, ''), h.language === 'zh' ? 'chinese' : '', h.grader ?? '', h.grade ?? '', h.sealedType ? `sealed ${h.sealedType}` : h.grader ? 'graded' : 'raw', h.sealedType ? '' : h.variant ?? '', h.sealedType ? '' : h.condition ?? '']
    .join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return words.every((w) => hay.includes(w));
}
const numberOrder = (a: Holding, b: Holding) => (a.setName ?? '').localeCompare(b.setName ?? '') || (parseInt((a.number ?? '').replace(/\D+/g, ''), 10) || 0) - (parseInt((b.number ?? '').replace(/\D+/g, ''), 10) || 0) || a.name.localeCompare(b.name);
const readLayout = (): Layout => { try { return localStorage.getItem('comps.collectionLayout') === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } };

/**
 * The condition a played copy was actually priced from, when it isn't its own.
 *
 * The source doesn't publish a price for every condition of every card, so a Heavily Played copy
 * may be valued from the Moderately Played listing beside it (docs/design/conditions.md). 'NM'
 * means nothing in the card's own condition range was priced at all.
 */
const pricedFrom = (h: Holding) => {
  if (h.grader || h.customValue != null || h.language === 'zh' || h.value == null) return null;
  const c = (h.condition ?? 'NM').toUpperCase();
  if (c === 'NM') return null;
  if (h.basis === 'raw') return 'NM';
  return h.basis && h.basis !== c ? h.basis : null;
};

/** A played raw copy valued at the Near Mint price — nothing in its range is priced yet. */
const onNmFallback = (h: Holding) => pricedFrom(h) === 'NM';

export function CollectionPage() {
  const user = useAccount();
  const [days, setDays] = useState('90');
  // Binder shown: 'all' or a binder id, remembered per browser (docs/design/binders.md).
  const binders = useBinders();
  const [picked, setPicked] = useState(lastBinder.get);
  const binder = picked === 'all' || !binders.loaded || binders.all.some((b) => b.id === picked) ? picked : 'all';
  const pick = (id: string) => { setPicked(id); lastBinder.set(id); };
  const current = binders.all.find((b) => b.id === binder) ?? null;
  const [binderSheet, setBinderSheet] = useState<null | 'new' | 'edit'>(null);
  // Select mode: tick cards, then Move to… a binder.
  const [selecting, setSelecting] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [moveAfterCreate, setMoveAfterCreate] = useState(false);
  const stopSelecting = () => { setSelecting(false); setSel(new Set()); };
  const moveSelected = async (to: string, created = false) => {
    const ids = [...sel];
    const cards = (data?.items ?? []).filter((h) => sel.has(h.id)).reduce((n, h) => n + h.quantity, 0);
    try {
      await post('/api/collection/move', { ids, to });
      invalidate('/api/');
      const name = created ? 'the new binder' : binders.all.find((b) => b.id === to)?.name ?? 'Main';
      toast(`Moved ${cards.toLocaleString()} card${cards === 1 ? '' : 's'} to ${name}.`);
      stopSelecting();
    } catch {
      toast("Couldn't move them. Try again when you're online.");
    }
  };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const { data, loading } = useData<Res>(`/api/collection?days=${days === '0' ? 3650 : days}&binder=${encodeURIComponent(binder)}`);
  // The whole collection (for the backup and the import's "already have"), whatever binder is shown.
  const { data: allData } = useData<Res>(binder === 'all' ? `/api/collection?days=${days === '0' ? 3650 : days}&binder=all` : '/api/collection?days=90&binder=all');
  const [filter, setFilter] = useState<'all' | 'raw' | 'graded' | 'sealed' | 'dupes'>('all');
  const [sort, setSort] = useState<Sort>('value');
  const [query, setQuery] = useState('');
  const [layout, setLayoutState] = useState<Layout>(readLayout);
  const setLayout = (l: Layout) => { setLayoutState(l); try { localStorage.setItem('comps.collectionLayout', l); } catch {} };
  const [scrub, setScrub] = useState<Pt | null>(null);
  const [sheet, setSheet] = useState<null | { cardId: string; holding?: Holding }>(null);
  const [sharing, setSharing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [paidOpen, setPaidOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const s = data?.summary;
  const pl = useMemo(() => profitOf(data?.items ?? []), [data]);
  // Played copies valued at the Near Mint price because there's no real price for their condition yet.
  const nmFallbackCount = useMemo(() => (data?.items ?? []).reduce((n, h) => n + (onNmFallback(h) ? h.quantity : 0), 0), [data]);

  const dupes = useMemo(() => duplicateIds(data?.items ?? []), [data]);
  const moved = useMemo(() => movers(data?.items ?? []), [data]);
  // A price for a whole lot (a collection bought, a trade night): split over the ticked cards by value.
  const paidForLot = async () => {
    const picked = (data?.items ?? []).filter((h) => sel.has(h.id));
    const answer = prompt(`What did you pay for these ${picked.length} entries altogether? It's split by what each card is worth, replacing what's saved on them.`);
    if (answer == null || !answer.replace(/[$,\s]/g, '')) return; // a lone "$" is not zero
    const split = splitPaid(picked, Number(answer.replace(/[$,]/g, '')));
    if (!split) { toast('Every picked card needs a price to split by, and the amount must be a number.'); return; }
    for (const [id, costBasis] of split) await patch(`/api/collection/${id}`, { costBasis });
    invalidate('/api/');
    toast(`Saved what you paid for ${split.size} entries.`);
    stopSelecting();
  };

  const items = useMemo(() => {
    let xs = data?.items ?? [];
    if (filter === 'raw') xs = xs.filter((h) => !h.grader && !h.sealedType);
    if (filter === 'sealed') xs = xs.filter((h) => h.sealedType);
    if (filter === 'graded') xs = xs.filter((h) => h.grader);
    if (filter === 'dupes') xs = xs.filter((h) => dupes.has(h.id));
    const gain = (h: Holding) => (h.costBasis != null && h.value != null ? (h.value - h.costBasis) * h.quantity : -Infinity);
    const words = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) xs = xs.filter((h) => matches(h, words));
    const by = { value: (a: Holding, b: Holding) => (b.total ?? 0) - (a.total ?? 0), profit: (a: Holding, b: Holding) => gain(b) - gain(a), recent: (a: Holding, b: Holding) => b.createdAt - a.createdAt, name: (a: Holding, b: Holding) => a.name.localeCompare(b.name), number: numberOrder }[sort];
    return [...xs].sort(by);
  }, [data, filter, sort, query]);
  const { limit, end: more } = usePaged(PAGE, items.length, [filter, sort, query, layout]);

  const graded = useMemo(() => (data?.items ?? []).reduce((n, h) => n + (h.grader ? h.quantity : 0), 0), [data]);

  const sealed = useMemo(() => (data?.items ?? []).filter((h) => h.sealedType).reduce((a, h) => ({ count: a.count + h.quantity, unpriced: a.unpriced + (h.value == null ? h.quantity : 0), rows: a.rows + 1 }), { count: 0, unpriced: 0, rows: 0 }), [data]);

  const points: Pt[] = (s?.history ?? []).map(([d, v]) => ({ d, v }));
  const first = points[0]?.v;
  const shown = scrub?.v ?? s?.value ?? null;
  const games = s ? GAMES.filter((g) => (s.byGame[g] ?? 0) > 0) : [];
  const add = () => openPalette({ placeholder: 'Find a card to add', onPick: (c) => setSheet({ cardId: c.id }) });

  // Each line says what the page is, in its own words, so you can pick one without opening four.
  // A group with nothing in it (no accounts, or the server build) doesn't get a heading.
  const menuGroups = [
    { label: 'Files', items: [
      ...(STATIC ? [{ icon: <IconUpload size={18} />, label: 'Import', desc: 'Cards from a CSV or a backup file', onClick: () => setImporting(true) }] : []),
      { icon: <IconDownload size={18} />, label: 'Download backup', desc: 'Every card as a JSON and a CSV file', disabled: !allData?.items.length,
        onClick: async () => { if (allData) toast(`Saved ${await downloadBackup(allData.items)} cards to your Downloads`); } },
    ] },
    { label: 'Records', items: [
      { icon: <IconHistory size={18} />, label: 'History', desc: 'Every time cards were added, newest first', href: '/history' },
      { icon: <IconTag size={18} />, label: 'Sales', desc: 'Cards you have recorded as sold', href: '/sales' },
    ] },
    { label: 'Tools', items: [
      { icon: <IconTrade size={18} />, label: 'Trade calculator', desc: 'Both sides of a trade at today’s prices', href: '/calc' },
      { icon: <IconList size={18} />, label: 'Collection report', desc: 'A printable list at market prices', href: '/report' },
    ] },
    { label: 'People', items: STATIC && accountsEnabled ? [
      { icon: <IconShare size={18} />, label: 'Share', desc: 'A link to your collection for someone else', onClick: () => setSharing(true) },
      { icon: <IconPeople size={18} />, label: 'Collectors', desc: 'Collectors who chose to be listed, and what they have', href: '/collectors' },
      { icon: <IconStack size={18} />, label: 'Together', desc: 'Your cards next to another collector’s', href: '/together' },
    ] : [] },
  ].filter((g) => g.items.length) as { label: string; items: MenuItem[] }[];

  return (
    <div class="page">
      {/* Adding a card is the thing people came to do; the other nine were ghost buttons of the
          same weight beside it, three rows of them on a phone before any card appeared. */}
      <Header title="Collection" actions={<>
        <button class="btn" onClick={() => setMenu(true)} aria-haspopup="dialog">More</button>
        <button class="btn primary" onClick={add}><IconPlus size={17} />Add card</button>
      </>}>
        {STATIC && <span>{user ? 'Saved to your account' : 'Saved in this browser'}</span>}
      </Header>

      {menu && <MoreSheet groups={menuGroups} onClose={() => setMenu(false)} />}

      {STATIC && accountsEnabled && !user && (
        <div class="panel signin-banner">
          <div>
            <div class="g-title">Keep your collection in your account</div>
            <div class="g-desc">Sign in to see it on every device and in the iPhone app. Cards here are added to your account.</div>
          </div>
          <Link class="btn primary" href="/settings#account">Sign in</Link>
        </div>
      )}

      {(binder !== 'all' || (data && data.items.length > 0)) && (
        <BinderChips binders={binders.all} value={binder} onPick={pick} onNew={() => setBinderSheet('new')} />
      )}

      {STATIC && <GiftsWaiting />}

      {loading && !data && <SkRows n={6} />}

      {data && !data.items.length && current && (
        <Empty icon={<IconStack size={26} />} title={`No cards in ${current.name}`} action={<button class="btn primary" onClick={add}><IconPlus size={17} />Add cards</button>}>
          Move cards here from the list, or set it as where new cards go.
        </Empty>
      )}

      {data && !data.items.length && !current && (
        <Empty icon={<IconStack size={26} />} title="Your collection is empty" action={<><button class="btn primary" onClick={add}><IconPlus size={17} />Add your first card</button>{STATIC && <button class="btn" onClick={() => setImporting(true)}><IconUpload size={17} />Import from a file</button>}</>}>
          {STATIC ? (user ? 'Scan cards with the iPhone app (signed in with the same account) or add them by name — they appear everywhere.' : 'Add cards by name, or sign in to see the cards you scan with the iPhone app.') : 'Scan cards with the iPhone app (they sync here), or add them by name.'}
        </Empty>
      )}

      {s && data && data.items.length > 0 && (
        <>
          <div class={`portfolio${scrub ? ' scrubbing' : ''}`}>
            <div class="price-block flush">
              <div class="price-label binder-label">
                <span>{scrub ? scrub.d : current ? `${current.name} value` : 'Collection value'}</span>
                {current && <button class="btn icon sm" aria-label="Binder options" onClick={() => setBinderSheet('edit')}>⋯</button>}
              </div>
              <div class="price-big"><Counter value={shown} /></div>
              <div class="price-deltas">
                {scrub ? <Delta value={first && shown ? shown / first - 1 : null} pill /> : <>
                  <span class={`delta pill ${s.change7d >= 0 ? 'up' : 'down'}`}>{signedMoney(s.change7d)}</span>
                  <Delta value={s.change7dPct} /><span class="muted">{s.change7dSince ? `since ${shortDate(s.change7dSince)}` : 'this week'}</span>
                </>}
              </div>
              {sealed.unpriced > 0 && (
                <div class="price-meta">{sealed.unpriced === 1 ? '1 sealed item has no market price and isn’t counted.' : `${sealed.unpriced.toLocaleString()} sealed items have no market price and aren’t counted.`}</div>
              )}
              {nmFallbackCount > 0 && (
                <div class="price-meta">
                  {nmFallbackCount === 1 ? '1 played card is' : `${nmFallbackCount.toLocaleString()} played cards are`} valued at Near Mint. There's no price for their condition yet.
                </div>
              )}
              {(
                <div class="stat-tiles">
                  <div class="stat-tile"><b class="num">{(s.count - sealed.count).toLocaleString()}</b><span>Cards</span></div>
                  <div class="stat-tile"><b class="num">{(s.unique - sealed.rows).toLocaleString()}</b><span>Unique</span></div>
                  <div class="stat-tile"><b class="num">{graded.toLocaleString()}</b><span>Graded</span></div>
                  {sealed.count > 0 && <div class="stat-tile"><b class="num">{sealed.count.toLocaleString()}</b><span>Sealed</span></div>}
                </div>
              )}
              {(pl.covered > 0 ? (
                <div class="gain-line">
                  <span class={pl.profit >= 0 ? 'up' : 'down'} data-strong>{signedMoney(pl.profit)} {pl.profit >= 0 ? 'profit' : 'loss'} ({pct(pl.pct, { digits: Math.abs(pl.pct ?? 0) >= 0.1 ? 0 : 1 })})</span><span class="muted">on {money(pl.paid)} paid</span>
                </div>
              ) : null)}
              {pl.covered < pl.copies && (
                <button class="link-btn paid-note" onClick={() => setPaidOpen(true)}>
                  {pl.covered > 0 ? `Based on ${pl.covered.toLocaleString()} of ${pl.copies.toLocaleString()} cards. Add what you paid →` : 'Add what you paid to see your profit →'}
                </button>
              )}
            </div>
            {moved.length > 0 && (
              <div class="movers">
                <span class="muted">This week</span>
                {moved.map(({ h, change }) => (
                  <Link class="chip" href={cardHref(h.cardId)} key={h.id}>{h.name} <span class={change >= 0 ? 'up' : 'down'}>{signedMoney(change)}</span></Link>
                ))}
              </div>
            )}
            <div class="chart-block">
              <div class="toolbar chart-tools">
                <span class="spacer" />
                <Segmented value={days} onChange={setDays} label="Range" options={[{ value: '30', label: '1M' }, { value: '90', label: '3M' }, { value: '180', label: '6M' }, { value: '365', label: '1Y' }]} />
              </div>
              {current ? <div class="chart-empty muted">No chart for a single binder yet. The value above is for the cards in this binder today.</div>
                : points.length > 1 ? <AreaChart points={points} height={120} onScrub={setScrub} label="Collection value over time" /> : <div class="chart-empty muted">The chart fills in as price history accumulates.</div>}
            </div>
            {games.length > 1 && (
              <div class="mix">
                <div class="seg-bar" role="img" aria-label={games.map((g) => `${GAME_LABEL[g]} ${money(s.byGame[g])}`).join(', ')}>
                  {games.map((g) => <i style={{ flexGrow: s.byGame[g], background: `var(--c-${g})` }} title={`${GAME_LABEL[g]}: ${money(s.byGame[g])}`} />)}
                </div>
                <div class="legend">
                  {games.map((g) => <span><i style={{ background: `var(--c-${g})` }} />{GAME_LABEL[g]} <b>{money(s.byGame[g])}</b></span>)}
                </div>
              </div>
            )}
          </div>

          <div class="toolbar coll-tools">
            <Segmented value={filter} onChange={setFilter} label="Filter" options={[{ value: 'all', label: 'All' }, { value: 'raw', label: 'Raw' }, { value: 'graded', label: 'Graded' }, ...(sealed.count > 0 ? [{ value: 'sealed' as const, label: 'Sealed' }] : []), ...(dupes.size > 0 ? [{ value: 'dupes' as const, label: 'Duplicates' }] : [])]} />
            <div class="input-wrap coll-search">
              <span class="prefix"><IconSearch size={14} /></span>
              <input class="input sm" type="search" placeholder="Search your cards" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} aria-label="Search your cards" />
            </div>
            <span class="spacer" />
            <select class="select" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)} aria-label="Sort">
              <option value="value">Value</option>
              <option value="profit">Profit</option>
              <option value="recent">Recent</option>
              <option value="name">Name</option>
              <option value="number">Set &amp; number</option>
            </select>
            <button class="btn sm" aria-pressed={selecting} onClick={() => (selecting ? stopSelecting() : (setSelecting(true), setLayout('list')))}>{selecting ? 'Done' : 'Select'}</button>
            <div class="layout-toggle" role="group" aria-label="Layout">
              <button class="btn icon sm" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} aria-label="List"><IconList size={16} /></button>
              <button class="btn icon sm" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} aria-label="Grid"><IconGrid size={16} /></button>
            </div>
          </div>

          {query && <div class="coll-found">{items.length} card{items.length === 1 ? '' : 's'} found</div>}
          {!items.length && <Empty icon={<IconSearch size={26} />} title="No cards match">Try fewer words, or another filter.</Empty>}

          {layout === 'grid' ? (
            <div class="coll-grid">
              {items.slice(0, limit).map((h) => {
                const card = { id: h.cardId, name: h.name, game: h.game, image: h.imageUrl, set: h.setName, number: h.number };
                return (
                  <Link href={cardHref(h.cardId)} prefetchUrl={cardApi(h.cardId)} class="coll-tile" onClick={() => setHero(h.cardId)} key={h.id}>
                    <Thumb card={card} size="lg" banner={h.language === 'zh' ? 'Chinese' : undefined} />
                    <div class="coll-tile-name">{h.name}</div>
                    <div class="coll-tile-meta">
                      <span class="row-value">{money(h.total)}</span>
                      {h.quantity > 1 && <span class="qty">×{h.quantity}</span>}
                      {h.grader && <GradeBadge grader={h.grader} grade={h.grade} />}
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
          <div class="holdings">
            {items.slice(0, limit).map((h, i) => {
              const gain = h.costBasis != null && h.value != null ? (h.value - h.costBasis) * h.quantity : null;
              const card = { id: h.cardId, name: h.name, game: h.game, image: h.imageUrl, set: h.setName, number: h.number };
              return (
                <div class={`row holding-row ${i < PAGE ? 'enter' : ''}`} style={{ '--i': i }} key={h.id}>
                  <Link href={cardHref(h.cardId)} prefetchUrl={cardApi(h.cardId)} class="holding-link" onClick={() => setHero(h.cardId)}>
                    <Thumb card={card} banner={h.language === 'zh' ? 'Chinese' : undefined} />
                    <div class="row-main">
                      <div class="row-title"><span class="t">{h.name}</span><JumboBadge set={h.setName} />{h.language === 'zh' && <span class="lang-pill">Chinese</span>}{h.quantity > 1 && <span class="qty">×{h.quantity}</span>}</div>
                      {/* Set, number, and on a phone the grade too, because the badge column is gone there.
                          As one run of text the whole tail was cut at the set name's mercy: a long set name
                          ("Miscellaneous Cards & Products") pushed " · PSA 10" off the end, and the grade is
                          the fact on this row that decides what the card is worth. The set name truncates;
                          the number and the grade don't. */}
                      <div class="row-sub split">
                        <span class="sub-set">{h.setName}</span>
                        {h.number ? <span class="sub-num"> · #{h.number}</span> : null}
                        {(h.grader || (h.condition && h.condition !== 'NM')) && <span class="sub-num phone-only"> · {h.grader ? `${h.grader} ${h.grade}` : h.condition}</span>}
                      </div>
                    </div>
                  </Link>
                  <GradeBadge grader={h.grader} grade={h.grade} condition={h.condition} sealed={h.sealedType} />
                  <div class="row-right h-gain">
                    {gain != null ? <><div class={`row-value ${gain >= 0 ? 'up' : 'down'}`}>{signedMoney(gain)}</div><div class="row-meta">paid {money(h.costBasis! * h.quantity)}</div></> : h.costBasis == null ? <button class="btn sm add-paid" onClick={() => setSheet({ cardId: h.cardId, holding: h })}>Add paid</button> : <div class="row-meta">—</div>}
                  </div>
                  <div class="row-right">
                    <div class="row-value">{money(h.total)}</div>
                    <Delta value={h.change7d} />
                    {pricedFrom(h) && <div class="row-meta muted">{pricedFrom(h)} price</div>}
                  </div>
                  {selecting
                    ? <label class="sel-box"><input type="checkbox" checked={sel.has(h.id)} onChange={() => toggle(h.id)} aria-label={`Select ${h.name}`} /></label>
                    : <button class="btn icon sm" onClick={() => setSheet({ cardId: h.cardId, holding: h })} aria-label={`Edit ${h.name}`}><IconPencil size={15} /></button>}
                </div>
              );
            })}
          </div>
          )}
          {items.length > limit && <div ref={more} class="coll-more muted">Showing {limit} of {items.length}…</div>}
        </>
      )}

      {paidOpen && <PaidSheet items={missingPaid(data?.items ?? [])} onClose={() => setPaidOpen(false)} />}
      {sheet && <HoldingSheet cardId={sheet.cardId} holding={sheet.holding} onClose={() => setSheet(null)} />}
      {sharing && <ShareSheet onClose={() => setSharing(false)} />}
      {selecting && <div class="sel-spacer" aria-hidden="true" style={{ height: 96 }} />}
      {selecting && (
        <div class="sel-bar" role="region" aria-label="Selected cards">
          <span class="num">{sel.size} selected</span>
          <button class="btn" disabled={!sel.size} onClick={paidForLot}>I paid…</button>
          <select class="select" value="" disabled={!sel.size} aria-label="Move to"
            onChange={async (e) => {
              const to = (e.target as HTMLSelectElement).value;
              (e.target as HTMLSelectElement).value = '';
              if (to === '__new') { setMoveAfterCreate(true); setBinderSheet('new'); } else if (to) await moveSelected(to);
            }}>
            <option value="">Move to…</option>
            {binders.all.map((b) => <option value={b.id}>{b.name}</option>)}
            <option value="__new">New binder…</option>
          </select>
          <button class="btn" disabled={!sel.size} onClick={async () => {
            const picked = (data?.items ?? []).filter((h) => sel.has(h.id)).map((h) => ({ ...h, variant: h.variantResolved ?? h.variant }));
            try { await navigator.clipboard.writeText(saleList(picked)); toast('Sale list copied. Paste it into your post.'); } catch { toast("Couldn't copy. Your browser blocked the clipboard."); }
          }}>Copy sale list</button>
          <button class="btn" onClick={stopSelecting}>Cancel</button>
        </div>
      )}
      {binderSheet && <BinderSheet mode={binderSheet} binder={binderSheet === 'edit' ? current : null} binders={binders} cards={s?.count ?? 0}
        onDone={async (id: string | null) => { if (moveAfterCreate && id) { setMoveAfterCreate(false); await moveSelected(id, true); } else if (id) pick(id); }}
        onClose={() => { setBinderSheet(null); setMoveAfterCreate(false); }} />}
      {importing && <ImportSheet have={allData?.items ?? []} onClose={() => setImporting(false)} />}
    </div>
  );
}
