import { useState, useRef } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Search,
  Check,
  Pin,
} from 'lucide-react'
import { cents, money, movement, quote, title, windowed } from './model.ts'
import type { Product, Category } from './model.ts'
import { useApp, Delta, Chart, Photo, Tile, Row, Watch, Meta, Segments } from './ui.tsx'

function Spotlight() {
  const { board, products, open, date } = useApp()
  const [page, setPage] = useState(0)
  const p = products.get(board.spotlight[page])!
  const points = board.history[p.id]?.[p.variants[0][0]] || []
  const touch = useRef(0)
  return (
    <section
      className={'hero slide' + page}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const d = touch.current - e.changedTouches[0].clientX
        if (Math.abs(d) > 60) setPage((page + Math.sign(d) + 4) % 4)
      }}
    >
      <div className="scene" />
      <div className="heroCopy" key={p.id}>
        <span className="kicker">
          <i /> Featured card
        </span>
        <h1>
          {title(p).split(' ')[0]} <em>{title(p).split(' ').slice(1).join(' ')}</em>
        </h1>
        <Meta p={p} />
        <div className="heroValue">
          {money(quote(p))}
          {points.at(-1)?.[0] === new Date(date).toISOString().slice(0, 10) && (
            <Delta value={movement(windowed(points, 7))} days={7} />
          )}
        </div>
        <div className="actions">
          <button className="primary" onClick={() => open(p)}>
            View card
          </button>
          <Watch p={p} />
        </div>
      </div>
      <button
        className="heroCard"
        key={'a' + p.id}
        onClick={() => open(p)}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
          const r = e.currentTarget.getBoundingClientRect()
          const x = (e.clientX - r.left) / r.width,
            y = (e.clientY - r.top) / r.height
          e.currentTarget.style.setProperty('--lean', (x - 0.5) * 22 + 'deg')
          e.currentTarget.style.setProperty('--rise', (0.5 - y) * 18 + 'deg')
          e.currentTarget.style.setProperty('--light', 100 * x + '%')
        }}
        onPointerLeave={(e) => {
          e.currentTarget.removeAttribute('style')
        }}
      >
        <Photo p={p} big />
      </button>
      <div className="dots">
        <button aria-label="Previous feature" onClick={() => setPage((page + 3) % 4)}>
          <ChevronLeft size={16} />
        </button>
        <span>0{page + 1}</span>
        {board.spotlight.map((id, i) => (
          <button
            title={'Spotlight ' + (i + 1)}
            aria-pressed={page === i}
            onClick={() => setPage(i)}
            key={id}
          />
        ))}
        <span>04</span>
        <button aria-label="Next feature" onClick={() => setPage((page + 1) % 4)}>
          <ChevronRight size={16} />
        </button>
      </div>
    </section>
  )
}
export function Movers({ full = false }: { full?: boolean }) {
  const { board, products, panel, date } = useApp()
  const [days, set] = useState('30')
  return (
    <section className={'movers ' + (full ? 'full' : '')}>
      <div className="sectionHead">
        <h2>Market movers</h2>
        <Segments
          items={[
            ['7', '7D'],
            ['30', '30D'],
          ]}
          set={set}
          value={days}
        />
      </div>
      <div className="columnHeads">
        <span>Card / Set</span>
        <span>Price · {days}D</span>
      </div>
      {board.movers.slice(0, full ? 12 : 5).map((id) => {
        const p = products.get(id)!,
          history = board.history[id]?.[p.variants[0][0]] || []
        const line =
          history.at(-1)?.[0] === new Date(date).toISOString().slice(0, 10)
            ? windowed(history, Number(days))
            : []
        return (
          <Row key={id} p={p} sub={p.set}>
            <Chart data={line} tiny />
            <div className="numeric">
              <b>{money(quote(p))}</b>
              <Delta value={movement(line)} />
            </div>
          </Row>
        )
      })}
      {!full && (
        <button className="more" onClick={() => panel('movers')}>
          View all movers <span>+{board.movers.length - 5}</span>
        </button>
      )}
      {full && (
        <p className="hint">
          Largest recent moves among English cards of $20 or more.
        </p>
      )}
    </section>
  )
}
export function Deals({ full = false }: { full?: boolean }) {
  const { products, deals, panel, open } = useApp()
  return (
    <section className="block">
      <div className="sectionHead">
        <h2>Below market</h2>
        {!full && (
          <button className="link" onClick={() => panel('deals')}>
            See all
          </button>
        )}
      </div>
      {full && <p>Low asking prices in the feed. Check condition and availability before buying.</p>}
      <div className={full ? '' : 'dealGrid'}>
        {deals
          .filter((d) => d.kind === 'ask')
          .slice(0, full ? 60 : 6)
          .map((d) => {
            const p = products.get(Number(d.card.id.split(':')[1]))
            return (
              p && (
                <Row
                  key={d.card.id + d.variant}
                  p={p}
                  sub={p.set + ' · ' + d.variantLabel}
                  onClick={() => open(p, d.variant)}
                >
                  <div className="numeric">
                    <b>{money(cents(d.price))}</b>
                    <span className="up">{Math.round(d.discount * 100)}% below</span>
                  </div>
                </Row>
              )
            )
          })}
      </div>
    </section>
  )
}
export function Discover() {
  const { board, products, go } = useApp()
  const [type, setType] = useState<Category>('en')
  const rail = useRef<HTMLDivElement>(null)
  function scroll(direction: number) {
    const el = rail.current!
    if (direction > 0 && el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) el.scrollTo({ left: 0 })
    else if (direction < 0 && el.scrollLeft < 2) el.scrollTo({ left: el.scrollWidth })
    else el.scrollBy({ left: direction * el.clientWidth })
  }
  return (
    <div className="discover">
      <div className="lead">
        <Spotlight />
        <Movers />
      </div>
      <a className="nearby" href={import.meta.env.BASE_URL + 'stock'}>
        <span>Nearby stores</span>{' '}
        <span>
          Local stock <ArrowUpRight size={16} />
        </span>
      </a>
      <section className="chase block">
        <div className="sectionHead">
          <h2>Chase cards</h2>
          <Segments<Category>
            items={[
              ['en', 'English'],
              ['ja', 'Japanese'],
              ['sealed', 'Sealed'],
            ]}
            value={type}
            set={(v) => {
              setType(v)
              rail.current!.scrollLeft = 0
            }}
          />
          <div className="pager">
            <button className="icon" title="Previous cards" onClick={() => scroll(-1)}>
              <ChevronLeft />
            </button>
            <button className="icon" title="Next cards" onClick={() => scroll(1)}>
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="rail" ref={rail}>
          {board[type].map((id) => (
            <Tile key={id} p={products.get(id)!} />
          ))}
        </div>
      </section>
      <Deals />
      <div className="sectionHead block">
        <h2>Set library</h2>
        <button className="link" onClick={() => go('sets')}>
          All sets
        </button>
      </div>
      <div className="setGrid">
        {board.sets.slice(0, 3).map((id) => (
          <SetButton key={id} top={products.get(id)!} />
        ))}
      </div>
    </div>
  )
}
function SetButton({ top }: { top: Product }) {
  const { sets, book, go } = useApp(),
    cards = sets.get(top.setID)!.filter((p) => p.type !== 'sealed')
  const owned = new Set(book.lots.map((l) => l.product))
  const n = cards.filter((c) => owned.has(c.id)).length
  return (
    <button className="set" onClick={() => go('sets/' + top.setID)}>
      <Photo p={top} />
      <div className="grow">
        <span className="meta">
          {top.type === 'ja' ? 'JP' : 'EN'} · {top.year} · {top.code}
        </span>
        <h3>{top.set}</h3>
        <progress value={n} max={cards.length} />
        <span className="meta">
          {n} / {cards.length} collected
        </span>
      </div>
    </button>
  )
}
export function Sets({ id }: { id?: string }) {
  const { sets, products, board, book, go, save } = useApp()
  const pins = new Set(book.pins || [])
  function pin(sid: string, name: string) {
    const on = pins.has(sid)
    return (
      <button
        className="pin"
        title={(on ? 'Unpin ' : 'Pin ') + name}
        aria-pressed={on}
        onClick={() => {
          const next = new Set(pins)
          if (on) next.delete(sid)
          else next.add(sid)
          save({ ...book, pins: [...next] })
        }}
      >
        <Pin size={18} fill={on ? 'currentColor' : 'none'} />
      </button>
    )
  }
  const [q, setQ] = useState(''),
    [filter, set] = useState('all')
  const list = sets.get(id || '')
  if (list) {
    const owned = new Set(book.lots.map((l) => l.product))
    const cards = list.filter((p) => p.type !== 'sealed')
    const missing = cards.filter((p) => !owned.has(p.id))
    const cost = missing.reduce((a, p) => a + (quote(p) ?? 0), 0)
    return (
      <>
        <button className="link" onClick={() => go('sets')}>
          <ChevronLeft size={16} />
          All sets
        </button>
        <h1>
          {list[0].set} {pin(list[0].setID, list[0].set)}
        </h1>
        <p>
          {cards.length - missing.length} of {cards.length} cards owned · {money(cost)} for priced missing
          cards, one of each
        </p>
        <Segments
          items={[
            ['all', 'All cards'],
            ['need', 'Missing'],
            ['have', 'Owned'],
            ['box', 'Sealed'],
          ]}
          set={set}
          value={filter}
        />
        <div className="grid block">
          {(filter === 'box'
            ? list.filter((p) => p.type === 'sealed')
            : filter === 'need'
              ? missing
              : filter === 'have'
                ? cards.filter((p) => owned.has(p.id))
                : cards
          ).map((p) => (
            <div key={p.id} className={p.type !== 'sealed' && !owned.has(p.id) ? 'slot unowned' : 'slot'}>
              <Tile p={p} />
              {owned.has(p.id) && (
                <span className="owned">
                  <Check size={15} />
                </span>
              )}
            </div>
          ))}
        </div>
      </>
    )
  }
  const tops = new Map(board.sets.map((id) => [products.get(id)!.setID, products.get(id)!]))
  for (const [sid, group] of sets)
    if (!tops.has(sid)) {
      const sorted = group
        .filter((p) => p.type !== 'sealed')
        .sort((a, b) => (quote(b) || 0) - (quote(a) || 0))
      if (sorted.length) tops.set(sid, sorted[0])
    }
  const owned = new Set(book.lots.map((l) => l.product))
  const score = new Map<string, number>()
  for (const sid of tops.keys()) {
    const cards = sets.get(sid)!.filter((p) => p.type !== 'sealed')
    score.set(
      sid,
      (pins.has(sid) ? 2 : 0) + cards.filter((p) => owned.has(p.id)).length / Math.max(1, cards.length),
    )
  }
  const results = [...tops.values()]
    .sort((a, b) => score.get(b.setID)! - score.get(a.setID)!)
    .filter((t) => (t.set + ' ' + t.code + ' ' + t.year).toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <h1>Set library</h1>
      <div className="field">
        <Search />
        <input placeholder="Set, year or code" value={q} onChange={(e) => setQ(e.currentTarget.value)} />
      </div>
      <p>{results.length} sets · Pinned first, then by completion</p>
      <div className="setGrid">
        {results.map((t) => (
          <div className="setEntry" key={t.setID}>
            <SetButton top={t} />
            {pin(t.setID, t.set)}
          </div>
        ))}
      </div>
    </>
  )
}
