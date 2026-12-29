import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState, useDeferredValue } from 'react'
import { Compass, Store, LibraryBig, Search, Star, ArrowLeftRight, Bell, CircleUserRound, Settings, Layers } from 'lucide-react'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/source-serif-4/index.css'
import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './style.css'
import './print.css'
import './night.css'
import './accounts.css'
import { Trade, blank } from './Trade.tsx'
import { Stock } from './Stock.tsx'
import { findProducts, money, quote, normalize } from './model.ts'
import type { Product, Category, Lot, Book } from './model.ts'
import { load } from './feed.ts'
import type { Market } from './feed.ts'
import { Context, Dialog, Row, useApp, Segments } from './ui.tsx'
import type { Panel } from './ui.tsx'
import { Discover, Sets, Movers, Deals } from './Discover.tsx'
import { Detail } from './Detail.tsx'
import { Collection, Watchlist, LotForm } from './Collection.tsx'
import { readBook, writeBook, refreshSales, product } from './library.ts'
import { startSync, onSync } from '../lib/sync'
import { onAuth, currentUser } from '../lib/supabase'

const base = import.meta.env.BASE_URL
/** Sections this screen set draws itself; the others are the current pages. */
const tabs = [
  ['', 'Discover', Compass],
  ['collection', 'Collection', LibraryBig],
  ['sets', 'Sets', Layers],
  ['watchlist', 'Watchlist', Star],
  ['trade', 'Trade', ArrowLeftRight],
  ['stock', 'Stock', Store],
] as const
const own = ['', 'discover', 'collection', 'sets', 'watchlist', 'trade', 'stock']
const readRoute = () => location.pathname.slice(base.length).replace(/\/+$/, '')
const readCard = () => {
  const q = new URLSearchParams(location.search)
  return { id: Number(q.get('card')) || 0, variant: q.get('v') ?? undefined }
}
const stored = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem('comps.studio.' + k) ?? '') as T
  } catch {
    return d
  }
}
type SearchMemory = { query: string; type: Category | 'all'; limit: number; scroll: number }
function SearchPanel({ choose, memory }: { choose: (p: Product) => void; memory?: SearchMemory }) {
  const { all, board, products, book } = useApp()
  const [query, set] = useState(memory?.query ?? ''),
    q = useDeferredValue(query)
  const [type, filter] = useState<Category | 'all'>(memory?.type ?? 'all'),
    [limit, more] = useState(memory?.limit ?? 36)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!memory) return
    const frame = requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true })
      const dialog = field.current?.closest('dialog')
      if (dialog) dialog.scrollTop = memory.scroll
    })
    return () => cancelAnimationFrame(frame)
  }, [memory])
  function pick(p: Product) {
    if (memory)
      Object.assign(memory, { query, type, limit, scroll: field.current?.closest('dialog')?.scrollTop ?? 0 })
    choose(p)
  }
  const hits = useMemo(
    () =>
      normalize(q)
        ? findProducts(all, q, type, limit)
        : board[type === 'all' ? 'en' : type].map((id) => products.get(id)!),
    [all, q, type, limit],
  )
  return (
    <>
      <div className="field searchField">
        <Search size={20} />
        <input
          autoFocus
          ref={field}
          value={query}
          placeholder="Search by card, set or number"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && q === query && hits[0]) pick(hits[0])
          }}
          onChange={(e) => {
            set(e.currentTarget.value)
            more(36)
          }}
        />
      </div>
      <Segments<Category | 'all'>
        value={type}
        set={filter}
        items={[
          ['all', 'All'],
          ['en', 'English'],
          ['ja', 'Japanese'],
          ['sealed', 'Sealed'],
        ]}
      />
      <p>
        {!q
          ? 'Collector picks'
          : hits.length
            ? 'Matches'
            : 'No matches. Try the card name or collector number.'}
      </p>
      {hits.map((p) => {
        const count = book.lots.filter((l) => l.product === p.id).reduce((a, b) => a + b.count, 0)
        return (
          <Row p={p} key={p.id} onClick={() => pick(p)}>
            <div className="numeric">
              <b>{money(quote(p))}</b>
              {count > 0 && <small>{count} owned</small>}
            </div>
          </Row>
        )
      })}
      {hits.length === limit && (
        <button className="link" onClick={() => more(limit + 36)}>
          Load more
        </button>
      )}
    </>
  )
}
function App() {
  const [market, set] = useState<Market>(),
    [failed, fail] = useState(false)
  const [route, routeTo] = useState(readRoute),
    [card, show] = useState(readCard),
    [overlay, panel] = useState<Panel>(null),
    [lot, edit] = useState<Lot | null>(null)
  const [toast, notice] = useState(''),
    [version, bump] = useState(0),
    [offers, setOffers] = useState([blank(), blank()])
  const reload = () => bump((v) => v + 1)
  const scroll = useRef(0)
  const searchMemory = useRef<SearchMemory>({ query: '', type: 'all', limit: 36, scroll: 0 })

  // Cards you own that today's catalog doesn't list still show, unpriced.
  const products = useMemo(() => {
    const map = new Map(market?.products)
    for (const h of JSON.parse(localStorage.getItem('comps.holdings') ?? '[]')) {
      const id = product(h.cardId)
      if (id != null && !map.has(id))
        map.set(id, {
          id, type: 'en', name: h.name, set: h.setName ?? 'Other', setID: 'other', code: '', year: '',
          number: h.number ?? '', rarity: '', variants: [[h.variant ?? 'normal', null, null, null, null]], key: normalize(h.name),
        })
    }
    return map
  }, [market, version])
  const price = (cardId: string, variant: string | null) => {
    const p = products.get(product(cardId)!)
    const v = p?.variants.find((x) => x[0] === variant) ?? p?.variants[0]
    return { variant: v?.[0] ?? 'normal', raw: v?.[1] ?? null, g9: v?.[2] ?? null, psa10: v?.[3] ?? null }
  }
  const name = (id: number) => {
    const p = products.get(id)!
    return { name: p.name, set: p.set, number: p.number, sealed: p.type === 'sealed', image: `https://tcgplayer-cdn.tcgplayer.com/product/${id}_200w.jpg` }
  }
  const book = useMemo(() => readBook(price, stored<string[]>('pins', [])), [products, version])
  const still = stored('still', false)

  function save(next: Book, msg = '') {
    try {
      localStorage.setItem('comps.studio.pins', JSON.stringify(next.pins ?? []))
      if (next.still !== undefined) localStorage.setItem('comps.studio.still', JSON.stringify(next.still))
      writeBook(book, next, name)
      notice(msg)
    } catch {
      alert('Browser storage is unavailable. Your changes were not saved.')
    }
    reload()
  }
  function move() {
    routeTo(readRoute())
    show(readCard())
    panel(null)
    edit(null)
  }
  function go(path: string) {
    if (!own.includes(path.split('/')[0])) return location.assign(base + path)
    history.pushState({}, '', base + path)
    move()
    window.scrollTo(0, 0)
  }
  function open(p: Product, v?: string) {
    if (!card.id) scroll.current = window.scrollY
    panel(null)
    history.pushState({ card: true }, '', base + route + '?card=' + p.id + '&v=' + encodeURIComponent(v ?? p.variants[0][0]))
    show({ id: p.id, variant: v ?? p.variants[0][0] })
    edit(null)
  }
  function close() {
    if (history.state?.card) history.back()
    else {
      history.replaceState({}, '', base + route)
      move()
    }
  }
  function refresh() {
    fail(false)
    load().then(set, () => fail(true))
  }
  useEffect(() => {
    refresh()
    startSync()
    const offSync = onSync(reload)
    const offAuth = onAuth(reload)
    if (currentUser()) refreshSales().then(reload)
    window.addEventListener('popstate', move)
    // Links between these screens change page without reloading the catalog.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a')
      if (!a || a.target || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return
      const url = new URL(a.href)
      if (url.origin !== location.origin || !url.pathname.startsWith(base) || url.searchParams.has('classic')) return
      const path = url.pathname.slice(base.length)
      if (!own.includes(path.split('/')[0])) return
      e.preventDefault()
      history.pushState({}, '', url.pathname + url.search)
      move()
      window.scrollTo(0, 0)
    }
    document.addEventListener('click', onClick)
    window.addEventListener('storage', reload)
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        panel('search')
      }
    }
    window.addEventListener('keydown', onKey)
    const media = matchMedia('(prefers-color-scheme: dark)')
    const theme = () => {
      const t = localStorage.getItem('comps.theme')
      document.documentElement.dataset.theme = t === 'light' || t === 'dark' ? t : media.matches ? 'dark' : 'light'
    }
    theme()
    media.addEventListener('change', theme)
    return () => {
      offSync()
      offAuth()
      window.removeEventListener('popstate', move)
      document.removeEventListener('click', onClick)
      window.removeEventListener('storage', reload)
      window.removeEventListener('keydown', onKey)
      media.removeEventListener('change', theme)
    }
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => notice(''), 2700)
    return () => clearTimeout(t)
  }, [toast])

  if (!market)
    return (
      <div className="boot">
        <img src={base + 'mark.svg'} width="60" alt="Comps" />
        {failed ? (
          <button className="primary" onClick={refresh}>
            Retry connection
          </button>
        ) : (
          <span>Loading catalog…</span>
        )}
      </div>
    )
  const p = card.id ? products.get(card.id) : null
  const [page, sub, third] = route.split('/')
  const active = page === 'discover' ? '' : page
  const alerts = Object.entries(book.watch).filter(([k, v]) => v > 0 && (quote(products.get(+k)) ?? Infinity) <= v).length
  const link = (path: string) => ({
    href: base + path,
    onClick: (e: { preventDefault: () => void; metaKey: boolean; ctrlKey: boolean }) => {
      if (e.metaKey || e.ctrlKey || !own.includes(path)) return
      e.preventDefault()
      go(path)
    },
  })
  return (
    <Context.Provider value={{ ...market, products, book: { ...book, still }, save, open, edit, panel, go, notice }}>
      <header>
        <div className="shell nav">
          <a className="brand" {...link('')}>
            <svg viewBox="0 0 46 40" width="44" height="40" aria-hidden="true">
              <path fill="currentColor" d="M1 33 14 5h7L8 33zm10 0L24 5h7L18 33zm10 0L34 5h7L28 33z" />
            </svg>
            <i>Comps</i>
          </a>
          <nav>
            {tabs.map(([key, label, Icon]) => (
              <a key={key} {...link(key)} className={active === key ? 'active' : ''}>
                <Icon size={17} />
                {label}
              </a>
            ))}
          </nav>
          <button className="searchBtn" title="Search catalog" onClick={() => panel('search')}>
            <Search size={18} />
            <span>Search cards, sets…</span>
            <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <button title="Price alerts" className="plain" onClick={() => panel('alerts')}>
            <Bell size={20} />
            {alerts > 0 && <i />}
          </button>
          <a title="Settings" className="plain" href={base + 'settings'}>
            <Settings size={20} />
          </a>
          <a className="accountAccess" href={base + 'settings#account'} aria-label={currentUser() ? 'My account' : 'Sign in or register'}>
            <CircleUserRound size={20} />
            <span>{currentUser() ? 'Account' : 'Sign in'}</span>
          </a>
        </div>
      </header>
      <main className="shell">
        {page === 'stock' ? (
          <Stock key={route} storeId={third} product={new URLSearchParams(location.search).get('upc') ?? undefined} />
        ) : page === 'trade' ? (
          <Trade offers={offers} set={setOffers} />
        ) : page === 'collection' ? (
          <Collection />
        ) : page === 'sets' ? (
          <Sets id={sub} key={sub} />
        ) : page === 'watchlist' ? (
          <Watchlist />
        ) : (
          <Discover />
        )}
      </main>
      <footer className="shell">
        <span>Comps · USD estimates · {new Date(market.date).toLocaleDateString()}</span>
        {['deals', 'grading', 'mastersets', 'market', 'sealed', 'sales', 'history', 'collectors'].map((k) => (
          <a className="link" key={k} href={base + k}>
            {k === 'mastersets' ? 'Master Sets' : k[0].toUpperCase() + k.slice(1)}
          </a>
        ))}
        <a className="link" href={base + 'collection?classic'}>Binders, import & sharing</a>
      </footer>
      {p && (
        <Dialog wide name={p.name} close={close}>
          <Detail key={p.id} p={p} initial={card.variant} />
          <a className="link" href={base + 'card/tcg:' + p.id}>Grading and full details</a>
        </Dialog>
      )}
      {overlay && (
        <Dialog name={overlay} close={() => panel(null)}>
          {overlay === 'alerts' ? (
            <Watchlist alerts />
          ) : overlay === 'movers' ? (
            <Movers full />
          ) : overlay === 'deals' ? (
            <Deals full />
          ) : (
            <SearchPanel
              memory={overlay === 'search' ? searchMemory.current : undefined}
              choose={(x) => {
                if (overlay === 'search') return open(x)
                const side = overlay === 'tradeGive' ? 0 : 1
                setOffers(offers.map((o, i) => (i === side ? { ...o, products: [...o.products, x.id] } : o)))
                panel(null)
              }}
            />
          )}
        </Dialog>
      )}
      {lot && (
        <Dialog name="Holding" close={() => edit(null)}>
          <LotForm initial={lot} close={() => edit(null)} />
        </Dialog>
      )}
      {toast && <Toast text={toast} />}
    </Context.Provider>
  )
}
function Toast({ text }: { text: string }) {
  const [target, attach] = useState<Element>(document.body)
  useEffect(() => {
    attach(Array.from(document.querySelectorAll('dialog[open]')).at(-1) || document.body)
  })
  return createPortal(
    <div className="toast" role="status">
      {text}
    </div>,
    target,
  )
}
createRoot(document.getElementById('app')!).render(<App />)
