import { render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import './styles.css';
import './pages.css';
import { useLocation, Link, closePanel, goBack } from './lib/router';
import { useData, setToken, invalidate, STATIC } from './lib/api';
import { startSync } from './lib/sync';
import { ago, num } from './lib/format';
import type { Status } from './lib/types';
import { Mark, IconMarket, IconTag, IconStack, IconStar, IconGear, IconSearch, IconBinder, IconChecklist, IconX, IconBack, IconHistory, IconStore, IconTrade, IconPeople } from './components/icons';
import { Palette, openPalette, type PaletteOpts } from './components/Palette';
import { Sheet, Field } from './components/ui';
import { SealedPage, SealedProductPage } from './pages/Sealed';
import { TogetherPage } from './pages/Together';
import { MarketPage, lastRefresh } from './pages/Market';
import { DealsPage } from './pages/Deals';
import { GradingPage } from './pages/Grading';
import { CardPage } from './pages/CardPage';
import { CollectionPage } from './pages/Collection';
import { HistoryPage } from './pages/History';
import { WatchlistPage } from './pages/Watchlist';
import { SalesPage } from './pages/Sales';
import { CalculatorPage } from './pages/Calculator';
import { ReportPage } from './pages/Report';
import { SettingsPage } from './pages/Settings';
import { SetsPage, SetPage } from './pages/Sets';
import { MasterSetsPage, MasterSetPage } from './pages/MasterSets';
import { StockPage, StockStorePage } from './pages/Stock';
import { TradePage } from './pages/Trade';
import { TraderPage } from './pages/TradeTraders';
import { useTradeWaiting } from './pages/tradeShared';
import { SharedPage } from './pages/SharedCollection';
import { CollectorsPage } from './pages/Collectors';
import { useAccount } from './components/Account';
import { accountsEnabled } from './lib/supabase';

// The sections, in the same order as the iPhone app's tabs (the app has Scan, and Master Sets in Collection).
const NAV = [
  { href: '/', label: 'Collection', icon: IconStack, count: 'holdings' as const },
  { href: '/trade', label: 'Trade', icon: IconTrade },
  { href: '/deals', label: 'Deals', icon: IconTag, count: 'deals' as const },
  { href: '/stock', label: 'Stock', icon: IconStore },
  { href: '/mastersets', label: 'Master Sets', icon: IconChecklist },
];
// Sidebar only; on a phone these are reached from their section (History from Collection, Market from Deals, Watchlist from the top bar).
const MORE = [
  { href: '/market', label: 'Market', icon: IconMarket },
  { href: '/collectors', label: 'Collectors', icon: IconPeople },
  { href: '/history', label: 'History', icon: IconHistory },
  { href: '/sets', label: 'Sets', icon: IconBinder },
  { href: '/watchlist', label: 'Watchlist', icon: IconStar },
];

function route(path: string, panel = false) {
  if (path === '/' || path === '/collection') return { title: 'Collection', el: <CollectionPage /> };
  if (path === '/market') return { title: 'Market', el: <MarketPage /> };
  if (path === '/deals') return { title: 'Deals', el: <DealsPage /> };
  if (path === '/grading') return { title: 'Deals', el: <GradingPage /> };
  const sp = /^\/sealed\/(\d+)$/.exec(path);
  if (sp) return { title: 'Sealed', el: <SealedProductPage id={sp[1]} /> };
  if (path === '/together') return { title: 'Collection', el: <TogetherPage /> };
  if (path === '/sealed') return { title: 'Sealed', el: <SealedPage /> };
  if (path === '/stock') return { title: 'Stock', el: <StockPage /> };
  const ss = /^\/stock\/store\/([^/]+)$/.exec(path);
  if (ss) return { title: 'Store', el: <StockStorePage id={decodeURIComponent(ss[1])} key={ss[1]} /> };
  if (path === '/trade') return { title: 'Trade', el: <TradePage /> };
  if (path === '/collectors') return { title: 'Collectors', el: <CollectorsPage /> };
  const sh = /^\/s\/([a-f0-9]{32})$/i.exec(path);
  if (sh) return { title: 'Shared collection', el: <SharedPage token={sh[1].toLowerCase()} key={sh[1]} /> };
  const tr = /^\/trade\/u\/([^/]+)$/.exec(path);
  if (tr) return { title: 'Trader', el: <TraderPage handle={decodeURIComponent(tr[1])} key={tr[1]} /> };
  if (path === '/history') return { title: 'History', el: <HistoryPage /> };
  if (path === '/watchlist') return { title: 'Watchlist', el: <WatchlistPage /> };
  if (path === '/calc') return { title: 'Collection', el: <CalculatorPage /> };
  if (path === '/report') return { title: 'Collection', el: <ReportPage /> };
  if (path === '/sales') return { title: 'Collection', el: <SalesPage /> };
  if (path === '/settings') return { title: 'Settings', el: <SettingsPage /> };
  if (path === '/sets') return { title: 'Sets', el: <SetsPage /> };
  if (path === '/mastersets') return { title: 'Master Sets', el: <MasterSetsPage /> };
  const ms = /^\/mastersets\/([^/]+)$/.exec(path);
  if (ms) return { title: 'Master Set', el: <MasterSetPage id={decodeURIComponent(ms[1])} key={ms[1]} /> };
  const set = /^\/sets\/([^/]+)$/.exec(path);
  if (set) return { title: 'Set', el: <SetPage id={decodeURIComponent(set[1])} key={set[1]} /> };
  const m = /^\/card\/(.+)$/.exec(path);
  if (m) { const id = decodeURIComponent(m[1]); return { title: '', el: <CardPage id={id} key={id} panel={panel} /> }; }
  return { title: 'Not found', el: <div class="page"><h1>Not found</h1></div> };
}

/** The section a page belongs to (which tab is lit). */
function sectionOf(path: string) {
  if (path === '/' || path === '/collection' || path === '/history') return '/';
  if (path === '/deals' || path === '/grading') return '/deals';
  if (path === '/market' || path.startsWith('/sets')) return '/deals';
  if (path.startsWith('/trade') || path === '/collectors') return '/trade';
  return NAV.find((n) => n.href !== '/' && path.startsWith(n.href))?.href ?? null;
}


function Freshness({ st }: { st?: Status }) {
  if (!st) return null;
  const err = st.jobs.find((j) => j.status === 'error');
  const t = lastRefresh(st);
  return (
    <div class="freshness" title={err ? `${err.name}: ${err.message}` : undefined}>
      <span class={`dot ${st.running ? 'busy' : err ? 'err' : ''}`} />
      <span>{st.demo ? 'Sample data' : st.running ? `Refreshing ${st.running === 'all' ? 'prices' : st.running}…` : t ? `Prices ${ago(t)}` : 'Not refreshed yet'}</span>
    </div>
  );
}

function TokenPrompt({ onDone }: { onDone: () => void }) {
  const [v, setV] = useState('');
  return (
    <Sheet title="Access token" onClose={onDone} footer={(close) => <button class="btn primary" onClick={() => { setToken(v); invalidate('/api/'); close(); }}>Continue</button>}>
      <div class="sheet-body">
        <p class="muted" style={{ marginTop: 0, fontSize: 14 }}>This server is protected with <code>COMPS_TOKEN</code>. Enter it once; it's kept in this browser.</p>
        <Field label="Token"><input class="input" type="password" value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} /></Field>
      </div>
    </Sheet>
  );
}

function AccountChip() {
  const user = useAccount();
  if (!STATIC || !accountsEnabled) return null;
  return (
    <Link href="/settings#account" class="account-chip">
      <span class="account-avatar">{user ? user.email.slice(0, 1).toUpperCase() : '?'}</span>
      <span class="ellipsis">{user ? user.email : 'Sign in'}</span>
    </Link>
  );
}

/** How far down the sheet has to be dragged before letting go closes it. */
const DRAG_TO_CLOSE = 110;
/** Long enough for the sheet to slide out of the way, short enough not to feel like waiting. */
const CLOSE_MS = 190;

/** A card shown over the page you were on; drag it down, tap the dark area, Esc or × to close it. */
function CardPanel({ children }: { children: preact.ComponentChildren }) {
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const shut = useRef(false);

  /** Closes with the sheet sliding back where it came from, instead of blinking out. */
  const close = useCallback(() => {
    if (shut.current) return;
    shut.current = true;
    setClosing(true);
    setTimeout(closePanel, CLOSE_MS);
  }, []);

  useEffect(() => {
    // The panel scrolls on its own (the page underneath keeps its place).
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', onKey);
    document.body.classList.add('panel-open');
    return () => { removeEventListener('keydown', onKey); document.body.classList.remove('panel-open'); };
  }, []);

  // On a phone the card is a sheet, so it closes the way a sheet should: drag it down. Only from
  // the top of what it shows, so dragging never fights scrolling through the card.
  useEffect(() => {
    const el = panel.current, box = backdrop.current;
    if (!el || !box || !matchMedia('(max-width: 760px)').matches) return;
    let start = 0, moved = 0, dragging = false, decided = false;
    const begin = (e: TouchEvent) => {
      if (e.touches.length !== 1 || box.scrollTop > 0 || shut.current) return;
      start = e.touches[0].clientY; moved = 0; dragging = true; decided = false;
      el.style.transition = 'none';
    };
    const move = (e: TouchEvent) => {
      if (!dragging) return;
      moved = e.touches[0].clientY - start;
      // Wait for a few pixels before taking the gesture, and let an upward one scroll as usual.
      if (!decided) {
        if (Math.abs(moved) < 6) return;
        decided = true;
        if (moved < 0) { dragging = false; el.style.transition = ''; return; }
      }
      e.preventDefault();
      el.style.transform = `translateY(${moved > 0 ? moved : moved / 6}px)`;
    };
    const end = () => {
      if (!dragging) return;
      dragging = false;
      el.style.transition = '';
      el.style.transform = '';
      if (moved > DRAG_TO_CLOSE) close();
    };
    el.addEventListener('touchstart', begin, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', begin);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, [close]);

  return (
    <div ref={backdrop} class={`panel-backdrop${closing ? ' closing' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={panel} class="card-panel" role="dialog" aria-modal="true" aria-label="Card">
        <button class="panel-close" onClick={close} aria-label="Close"><IconX size={18} /></button>
        {children}
      </div>
    </div>
  );
}

const TOP_LEVEL = new Set(['/', '/collection', '/trade', '/deals', '/grading', '/stock', '/mastersets', '/market']);
const parentOf = (path: string) => (path.startsWith('/sets/') ? '/sets' : path === '/sets' ? '/market' : path.startsWith('/mastersets/') ? '/mastersets' : path.startsWith('/trade/') ? '/trade' : path.startsWith('/stock/') ? '/stock' : path.startsWith('/sealed/') ? '/sealed' : '/');

function App() {
  const loc = useLocation();
  const panelOpen = Boolean(loc.bg && loc.path.startsWith('/card/'));
  const path = panelOpen ? loc.bg!.path : loc.path;
  const panel = panelOpen ? route(loc.path, true) : null;
  const { data: st } = useData<Status>('/api/status', { refresh: 30_000 });
  const [palette, setPalette] = useState<PaletteOpts | null>(null);
  const [needToken, setNeedToken] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const tradeWaiting = useTradeWaiting();
  const r = route(path);

  useEffect(() => {
    const onPal = (e: Event) => setPalette((e as CustomEvent<PaletteOpts>).detail ?? {});
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
      else if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select')) { e.preventDefault(); openPalette(); }
    };
    const onAuth = () => setNeedToken(true);
    const onScroll = () => setScrolled(scrollY > 40);
    addEventListener('comps:palette', onPal);
    addEventListener('keydown', onKey);
    addEventListener('comps:unauthorized', onAuth);
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('comps:palette', onPal);
      removeEventListener('keydown', onKey);
      removeEventListener('comps:unauthorized', onAuth);
      removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => { document.title = !panelOpen && r.title ? `${r.title} · Comps` : 'Comps'; }, [path, panelOpen]);

  return (
    <div class="shell">
      <aside class="sidebar">
        <Link href="/" class="brand"><Mark size={21} />Comps<span class="brand-sub">Pokémon</span></Link>
        <button class="search-trigger" onClick={() => openPalette()}><IconSearch size={15} />Search<kbd>⌘K</kbd></button>
        {NAV.map((n) => (
          <Link href={n.href} class="nav-item" aria-current={sectionOf(path) === n.href && !MORE.some((m) => m.href === path) ? 'page' : undefined}>
            <n.icon size={19} />{n.label}
            {n.href === '/trade' && tradeWaiting > 0 && <span class="count badge">{tradeWaiting}</span>}
            {n.count && st && st.counts[n.count] > 0 && <span class="count">{num(st.counts[n.count])}</span>}
          </Link>
        ))}
        <div class="nav-label">More</div>
        {MORE.map((n) => (
          <Link href={n.href} class="nav-item" aria-current={path.startsWith(n.href) ? 'page' : undefined}><n.icon size={19} />{n.label}</Link>
        ))}
        <div class="sidebar-foot">
          <AccountChip />
          <Link href="/settings" class="nav-item" aria-current={path === '/settings' ? 'page' : undefined}><IconGear size={19} />Settings</Link>
          <Freshness st={st} />
        </div>
      </aside>

      <main class="main">
        <div class={`mobile-top ${scrolled ? 'scrolled' : ''}`}>
          {TOP_LEVEL.has(path)
            ? <Link href="/" aria-label="Comps home" style={{ color: 'var(--label)' }}><Mark size={24} /></Link>
            : <button class="btn icon sm back-btn" onClick={() => goBack(parentOf(path))} aria-label="Back"><IconBack size={20} /></button>}
          <span class="mt-title">{r.title}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button class="btn icon sm" style={{ background: 'none' }} onClick={() => openPalette()} aria-label="Search"><IconSearch size={19} /></button>
            <Link href="/watchlist" class="btn icon sm" style={{ background: 'none' }} aria-label="Watchlist"><IconStar size={19} /></Link>
            <Link href="/settings" class="btn icon sm" style={{ background: 'none' }} aria-label="Settings"><IconGear size={19} /></Link>
          </div>
        </div>
        {r.el}
      </main>
      {panel && <CardPanel>{panel.el}</CardPanel>}

      <nav class="tabbar" aria-label="Sections">
        {NAV.map((n) => (
          <Link href={n.href} class="tab" aria-current={sectionOf(path) === n.href ? 'page' : undefined}>
            <span class="tab-icon"><n.icon size={23} />{n.href === '/trade' && tradeWaiting > 0 && <span class="tab-badge">{tradeWaiting}</span>}</span>{n.label}
          </Link>
        ))}
      </nav>

      {palette && <Palette opts={palette} onClose={() => setPalette(null)} />}
      {needToken && <TokenPrompt onDone={() => setNeedToken(false)} />}
    </div>
  );
}

render(<App />, document.getElementById('app')!);
// Keep the collection in step with the iPhone app (when sync is set up in Settings).
if (STATIC) {
  startSync();
  // Drop alerts were removed; retire the service worker they used (and its push subscription).
  navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
}

// Sideways rows (era chips, deal types, suggested cards) have hidden scrollbars: let a mouse wheel scroll them.
const SIDEWAYS = '.scroll-chips, .tr-suggest-row, .seg.scroll, .tiles, .toolbar .chips';
addEventListener('wheel', (e) => {
  if (e.deltaX !== 0 || e.ctrlKey || !(e.target instanceof Element)) return;
  const row = e.target.closest<HTMLElement>(SIDEWAYS);
  if (!row || row.scrollWidth <= row.clientWidth) return;
  const max = row.scrollWidth - row.clientWidth;
  if ((e.deltaY < 0 && row.scrollLeft <= 0) || (e.deltaY > 0 && row.scrollLeft >= max)) return;
  row.scrollLeft += e.deltaY;
  e.preventDefault();
}, { passive: false });
