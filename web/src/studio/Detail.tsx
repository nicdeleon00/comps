import { useState, useEffect } from 'react'
import { Plus, ArrowUpRight, RefreshCw, Copy } from 'lucide-react'
import type { Product, Point } from './model.ts'
import { cents, finish, money, movement, windowed } from './model.ts'
import { historyFor, offersFor } from './feed.ts'
import { Meta, Chart, Watch, Row, Segments, Delta, useApp } from './ui.tsx'
import { createLot, describe, Target } from './Collection.tsx'
import { Inspect } from './Inspect.tsx'

export function Detail({ p, initial }: { p: Product; initial?: string }) {
  const { board, book, edit, notice, go, date, switchDay } = useApp()
  const [v, setV] = useState(initial || p.variants[0][0]),
    [days, period] = useState('30')
  const variant = p.variants.find((x) => x[0] === v) || p.variants[0]
  const [line, setLine] = useState<Point[]>([]),
    [offers, setOffers] = useState<Awaited<ReturnType<typeof offersFor>>>([])
  const [mode, status] = useState('loading'),
    [checking, check] = useState(false),
    [failed, fail] = useState(false)
  const lots = book.lots.filter((l) => l.product === p.id)
  useEffect(() => {
    let active = true
    const local = board.history[p.id]?.[v] || []
    setLine(local)
    if (local.length && local.at(-1)![0] === new Date(date).toISOString().slice(0, 10)) {
      status('ready')
      return
    }
    status('loading')
    historyFor(p, v)
      .then((points) => {
        if (active) {
          setLine(points.length ? points : local)
          status('ready')
        }
      })
      .catch(() => {
        if (active) status('offline')
      })
    return () => {
      active = false
    }
  }, [p.id, v, date])
  const points = windowed(line, Number(days))
  async function compare() {
    check(true)
    fail(false)
    try {
      const arr = await offersFor(p)
      setOffers(arr)
      fail(!arr.length)
    } catch {
      fail(true)
    } finally {
      check(false)
    }
  }
  return (
    <div className="detail">
      <div className="stage">
        <Inspect p={p} printing={variant[0]} />
      </div>
      <div className="facts">
        <span className="eyebrow">
          {p.type === 'ja' ? 'Japanese' : p.type === 'en' ? 'English' : 'Sealed'} · {p.rarity || p.code}
        </span>
        <h1>{p.name}</h1>
        <Meta p={p} />
        {p.variants.length > 1 && (
          <select aria-label="Printing" value={v} onChange={(e) => setV(e.currentTarget.value)}>
            {p.variants.map((x) => (
              <option value={x[0]} key={x[0]}>
                {finish(x[0])}
              </option>
            ))}
          </select>
        )}
        <div className="heroValue">
          {money(cents(variant[1]))}
          <Delta
            value={movement(points)}
            days={
              points.length > 1
                ? Math.round((Date.parse(points.at(-1)![0]) - Date.parse(points[0][0])) / 86400000)
                : undefined
            }
          />
        </div>
        <div className="actions">
          <button className="primary grow" onClick={() => edit(createLot(p, variant[0]))}>
            <Plus size={18} /> Add to collection
          </button>
          <Watch p={p} />
          <button
            title="Copy card link"
            className="icon"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(
                  location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname)
                    ? 'https://www.tcgplayer.com/product/' + p.id
                    : location.href,
                )
                notice('Link copied')
              } catch {
                notice('Clipboard unavailable')
              }
            }}
          >
            <Copy size={18} />
          </button>
        </div>
        {p.id in book.watch && <Target key={p.id} p={p} />}
        {lots.map((l) => (
          <Row p={p} key={l.id} sub={describe(l)} onClick={() => edit(l)}>
            <b>{l.count} owned</b>
          </Row>
        ))}
        <div className="sectionHead block">
          <h3>Price history</h3>
          <Segments
            items={[
              ['7', '7D'],
              ['30', '30D'],
              ['90', '90D'],
              ['0', 'All'],
            ]}
            value={days}
            set={period}
          />
        </div>
        {mode === 'loading' && !points.length ? <div className="skeleton" /> : <Chart data={points} />}
        {points.length > 1 && (
          <div className="priceRange">
            {(['Low', 'Median', 'High'] as const).map((label, i) => {
              const prices = points.map((x) => x[1]).sort((a, b) => a - b),
                mid = (prices.length - 1) / 2
              const value = [
                prices[0],
                (prices[Math.floor(mid)] + prices[Math.ceil(mid)]) / 2,
                prices.at(-1)!,
              ][i]
              return (
                <div key={label}>
                  <small>{label}</small>
                  <b>{money(cents(value))}</b>
                </div>
              )
            })}
          </div>
        )}
        {mode === 'offline' && <small>History offline. Showing available cached data.</small>}
        {switchDay && points[0]?.[0] < switchDay && (
          <small>Earlier prices use a different source before {switchDay}.</small>
        )}
        {variant[5] && (
          <div className="conditions">
            {Object.entries(variant[5]).map(([k, x]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{money(cents(x))}</b>
              </div>
            ))}
          </div>
        )}
        <div className="block">
          <button className="link" disabled={checking} onClick={compare}>
            <RefreshCw size={15} />
            {checking ? 'Checking…' : 'Compare Open TCG prices'}
          </button>
          {failed && <p>No comparison available. Try again later.</p>}
          {offers.map((o) => (
            <p key={o.finish}>
              {o.finish} · Market {money(cents(o.market))} · Low {money(cents(o.low))}
            </p>
          ))}
        </div>
        <div className="sectionHead block">
          <button className="link" onClick={() => go('sets/' + p.setID)}>
            Explore set
          </button>
          <a
            className="link"
            href={'https://www.tcgplayer.com/product/' + p.id}
            target="_blank"
            rel="noreferrer"
          >
            TCGplayer <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    </div>
  )
}
