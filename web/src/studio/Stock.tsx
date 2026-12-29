import { useEffect, useState } from 'react'
import { LocateFixed, ChartNoAxesCombined, Star } from 'lucide-react'
import { Segments, useApp } from './ui.tsx'
import { stockData, place } from './stockData.ts'

const base = import.meta.env.BASE_URL
const storeUrl = (id: string) => base + 'stock/store/' + encodeURIComponent(id)
type Item = {
  history?: [number, number][]
  upc: string
  name: string
  state?: {
    at: number
    count: number
    floor: number
    pending?: { at: number }
    rise?: { at: number; from: number }
  }
}
type Store = { id: string; address: string; zip: string; city: string; chain: string; number: string; lat: number; lon: number; distance: number; items: Item[] }
type EventRow = { at: number; store: string; items: string[] }
type Data = { at: number; stores: Store[]; events?: EventRow[]; startedAt?: number; radius?: number }
const central = 'America/Chicago'
const fullDay = new Intl.DateTimeFormat('en-US', { timeZone: central, month: 'short', day: 'numeric' })
const clock = new Intl.DateTimeFormat('en-US', { timeZone: central, hour: 'numeric', minute: '2-digit' })
function History({ data }: { data: Data }) {
  const [range, period] = useState('7'),
    [store, choose] = useState(''),
    [focus, select] = useState('')
  const now = Date.now()
  const today = fullDay.format(now)
  // Anchor at midday Central before walking across daylight saving transitions.
  const anchor = Date.parse(
    new Intl.DateTimeFormat('sv-SE', { timeZone: central }).format(now) + 'T18:00:00Z',
  )
  const days = Array.from({ length: Number(range) }, (_, i) => {
    const day = fullDay.format(anchor - (Number(range) - 1 - i) * 86400000)
    return {
      day,
      events: (data.events || []).filter(
        (e) => (!store || e.store === store) && fullDay.format(e.at) === day,
      ),
    }
  })
  const total = days.reduce((sum, d) => sum + d.events.length, 0)
  const max = Math.max(1, ...days.map((d) => d.events.length))
  const current =
    days.find((d) => d.day === focus) ?? days.filter((d) => d.events.length).at(-1) ?? days.at(-1)!
  return (
    <article className="restockGraph">
      <div className="graphHead">
        <h2>Restock history</h2>
        <Segments
          items={[
            ['7', '7D'],
            ['30', '30D'],
          ]}
          value={range}
          set={(r) => {
            period(r)
            select('')
          }}
        />
      </div>
      <div className="graphHead">
        <span>
          <b>{total}</b> recorded {total === 1 ? 'increase' : 'increases'}
        </span>
        <select
          aria-label="Chart store"
          value={store}
          onChange={(e) => {
            choose(e.currentTarget.value)
            select('')
          }}
        >
          <option value="">All stores</option>
          {data.stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.address}
            </option>
          ))}
        </select>
      </div>
      <div className="bars">
        {days.map(({ day, events }, i) => (
          <button
            key={day}
            title={day + ' · ' + events.length}
            aria-label={day + ', ' + events.length + ' recorded increases'}
            aria-pressed={current.day === day}
            onClick={() => select(day)}
          >
            <i style={{ height: events.length ? (80 * events.length) / max + '%' : '2px' }}>
              {!!events.length && <strong>{events.length}</strong>}
            </i>
            {(range === '7' || i === 0 || i === 29 || i % 6 === 0) && (
              <small>{range === '7' ? day.split(' ')[1] : day}</small>
            )}
          </button>
        ))}
      </div>
      <div className="eventList" aria-live="polite">
        <b>{current.day === today ? 'Today' : current.day}</b>
        {current.events.length === 0
          ? total
            ? ' · No recorded increases'
            : ' · No increases yet'
          : current.events.map((e) => {
              const shop = data.stores.find((s) => s.id === e.store)
              return (
                <div key={e.at + '-' + e.store}>
                  <time>{clock.format(e.at)}</time> {shop?.address} ·{' '}
                  {shop?.items
                    .filter((i) => e.items.includes(i.upc))
                    .map((i) => i.name)
                    .join(', ')}
                </div>
              )
            })}
      </div>
      <small>
        Tracking since {fullDay.format(data.startedAt || data.at)} · Central time
      </small>
    </article>
  )
}
const hour = 3600000
function status({ state: s }: Item, now: number) {
  if (!s || now - s.at > 3 * hour) return 'Stale'
  if (!s.count) return 'Out'
  if (s.rise && now - s.rise.at <= 6 * hour) return 'Likely restock'
  if (s.count <= s.floor) return 'Usual count'
  if (s.pending) return 'Checking rise'
  return 'Reported'
}

type ShopResult = { shop: Store; events: EventRow[] }
function ShopDetail({
  result,
  back,
  initial,
  favorites,
}: {
  result: ShopResult
  back: () => void
  initial?: string
  favorites: ReturnType<typeof useFavorites>
}) {
  const { shop, events } = result
  const [upc, pick] = useState(
    shop.items.find((i) => i.upc === initial)?.upc ??
      shop.items.find((i) => i.history?.length)?.upc ??
      shop.items[0].upc,
  )
  function chooseProduct(id: string) {
    pick(id)
    select(undefined)
    history.replaceState(null, '', storeUrl(shop.id) + '?upc=' + encodeURIComponent(id))
  }
  const [days, range] = useState('1')
  const active = shop.items.find((i) => i.upc === upc)!
  const samples = active.history || []
  const last = samples.at(-1)
  const [selected, select] = useState<number>()
  const now = Date.now()
  const points = samples.filter(([at]) => at >= now - Number(days) * 24 * hour)
  const max = Math.max(2, ...points.map((p) => p[1]))
  const start = now - Number(days) * 24 * hour
  const x = (t: number) => 12 + (576 * (t - start)) / (now - start)
  const y = (count: number) => 156 - (132 * count) / max
  const point = points.find((p) => p[0] === selected) ?? points.at(-1)
  const short = (ms: number) =>
    new Date(ms).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  return (
    <section className="stock">
      <button className="link" onClick={back}>
        ← Local stock
      </button>
      <p className="eyebrow">
        {shop.chain} · #{shop.number} · {shop.zip}
      </p>
      <div className="favLine">
        <h1>{shop.address}</h1>
        {favorites.star(shop)}
      </div>
      {favorites.message && <p role="status">{favorites.message}</p>}
      <article className="restockGraph">
        <div className="graphHead">
          <h2>Inventory history</h2>
          <Segments
            items={[
              ['1', '24H'],
              ['7', '7D'],
              ['14', '14D'],
            ]}
            value={days}
            set={range}
          />
        </div>
        <label>
          Product
          <select
            aria-label="Product"
            value={upc}
            onChange={(e) => {
              chooseProduct(e.currentTarget.value)
            }}
          >
            {shop.items.map((i) => (
              <option key={i.upc} value={i.upc}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
        <div className="graphHead">
          <span>
            <b>{point?.[1] ?? '—'}</b> reported
          </span>{' '}
          {point && short(point[0])}
        </div>
        <svg
          className="stockLine"
          viewBox="0 0 600 175"
          role="img"
          aria-label={active.name + ' reported units over time'}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const px = ((e.clientX - rect.left) * 600) / rect.width
            if (points.length)
              select(points.reduce((a, b) => (Math.abs(x(b[0]) - px) < Math.abs(x(a[0]) - px) ? b : a))[0])
          }}
          onPointerLeave={() => select(undefined)}
        >
          {[0, 0.5, 1].map((v) => (
            <path d={'M12 ' + y(max * v) + 'H588'} key={v} stroke="var(--line)" />
          ))}
          <path
            d={points
              .map(
                ([at, n], i) =>
                  (!i ? 'M' + x(at) + ' ' : 'H' + x(at) + ' V') + y(n),
              )
              .join(' ')}
            fill="none"
            stroke="var(--orange)"
            strokeWidth={3}
          />
          {points.map(([at, n]) => (
            <circle key={at} cx={x(at)} cy={y(n)} r={point?.[0] === at ? 6 : 2.5} fill="var(--orange)" />
          ))}
        </svg>
        <div className="graphHead">
          <small>{short(start)}</small>
          <small>Now</small>
        </div>
        {last ? (
          <small>
            First recorded {short(samples[0][0])}. Each point is a change in the count, or the latest check.
          </small>
        ) : (
          <small>No readings for this product yet.</small>
        )}
        <details>
          <summary>View readings</summary>
          {[...points].reverse().map(([t, n]) => (
            <div key={t}>
              {short(t)} · {n} units
            </div>
          ))}
        </details>
      </article>
      <h2>Products at this store</h2>
      <p>Choose a product to see its readings above.</p>
      <div className="productTrends">
        {shop.items.map((item) => {
          const readings = (item.history || []).filter(([at]) => at >= start)
          const peak = Math.max(1, ...readings.map((r) => r[1]))
          const px = (t: number) => 4 + ((t - start) / (now - start)) * 124
          const py = (q: number) => 31 - (q / peak) * 26
          return (
            <button
              key={item.upc}
              aria-pressed={item.upc === upc}
              onClick={() => {
                chooseProduct(item.upc)
                document.querySelector('.stock .restockGraph')?.scrollIntoView({ block: 'start' })
              }}
            >
              <span>
                {item.name}
                <small>{readings.length} readings</small>
              </span>
              <svg viewBox="0 0 132 36" aria-hidden="true">
                <path
                  d={readings
                    .map(
                      ([t, q], i) =>
                        (!i ? 'M' + px(t) + ' ' : 'H' + px(t) + ' V') +
                        py(q),
                    )
                    .join(' ')}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                />
                {readings.map(([t, q]) => (
                  <circle key={t} cx={px(t)} cy={py(q)} r={1.8} fill="currentColor" />
                ))}
              </svg>
              <b>{readings.at(-1)?.[1] ?? '—'}</b>
            </button>
          )
        })}
      </div>
      <History
        data={{
          at: now,
          events,
          stores: [shop],
          startedAt: Math.min(now, ...shop.items.map((i) => i.history?.[0]?.[0] ?? now)),
        }}
      />
    </section>
  )
}

type FavoriteProps = { storeId?: string; product?: string }
function useFavorites(stores: Store[]) {
  const [saved, update] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('comps.studio.favStores') ?? '[]')
    } catch {
      return []
    }
  })
  function star(s: Store) {
    const on = saved.includes(s.id)
    const label = (on ? 'Remove favorite ' : 'Favorite ') + s.address
    return (
      <button
        className="storeStar"
        title={label}
        aria-label={label}
        aria-pressed={on}
        onClick={() => {
          const next = on ? saved.filter((id) => id !== s.id) : [...saved, s.id]
          localStorage.setItem('comps.studio.favStores', JSON.stringify(next))
          update(next)
        }}
      >
        <Star size={20} fill={on ? 'currentColor' : 'none'} />
      </button>
    )
  }
  const mine = stores.filter((s) => saved.includes(s.id))
  const controls = (
    <section className="favControls">
      <div className="favLine">
        <strong>
          <Star size={16} /> Favorite stores · {mine.length}
        </strong>
      </div>
      <small>{mine.length ? 'Saved in this browser.' : 'Star a store to keep it at the top.'}</small>
      {mine.length > 0 && (
        <div className="favoriteList">
          {mine.map((s) => (
            <div key={s.id}>
              <a href={storeUrl(s.id)}>
                {s.address} <small>#{s.number}</small>
              </a>
              {star(s)}
            </div>
          ))}
        </div>
      )}
    </section>
  )
  return { controls, star, saved, message: '' }
}

export function Stock({ storeId, product }: FavoriteProps) {
  const { go } = useApp()
  const [search, edit] = useState(() => localStorage.getItem('stock.zip') || '')
  const [zip, setZip] = useState(search)
  const [radius, change] = useState(localStorage.getItem('stock.radius') || '50')
  const [area, setArea] = useState<{ city: string; state: string; lat: number; lon: number }>()
  const [data, set] = useState<Data>(),
    [err, error] = useState(''),
    [mode, filter] = useState('all')
  const [pos, locate] = useState<number[]>(),
    [issue, message] = useState('')
  const [now, tick] = useState(Date.now)
  const favorites = useFavorites(data?.stores ?? [])
  useEffect(() => {
    const ctl = new AbortController()
    const load = () => {
      tick(Date.now())
      stockData(ctl.signal).then(
        (d) => {
          set(d)
          error('')
        },
        (e) => {
          if (!ctl.signal.aborted) error(e instanceof Error ? e.message : 'Couldn’t load inventory.')
        },
      )
    }
    load()
    const timer = setInterval(load, 300000)
    return () => {
      clearInterval(timer)
      ctl.abort()
    }
  }, [])
  useEffect(() => {
    let live = true
    setArea(undefined)
    if (!zip) return
    place(zip).then(
      (p) => {
        if (!live) return
        if (!p) return message('Enter a valid five-digit US ZIP code.')
        setArea({ city: p[0], state: p[1], lat: p[2], lon: p[3] })
        localStorage.setItem('stock.zip', zip)
        message('')
      },
      () => live && message('Couldn’t look up that ZIP. Try again.'),
    )
    return () => {
      live = false
    }
  }, [zip])
  function searchArea(next: string) {
    locate(undefined)
    message('')
    setZip(next)
    edit(next)
    filter('all')
  }
  if (storeId) {
    const back = () => go('stock')
    const shop = data?.stores.find((s) => s.id === decodeURIComponent(storeId))
    if (!shop)
      return (
        <section className="stock">
          <button className="link" onClick={back}>
            ← Local stock
          </button>
          <p role="status">{err || (data ? 'This store isn’t being checked any more.' : 'Loading store history…')}</p>
        </section>
      )
    return (
      <ShopDetail
        key={storeId}
        result={{ shop, events: data!.events!.filter((e) => e.store === shop.id) }}
        back={back}
        initial={product}
        favorites={favorites}
      />
    )
  }
  function near() {
    if (pos) {
      locate(undefined)
      message('')
      return
    }
    if (!navigator.geolocation) {
      message('Location unavailable. Showing the selected ZIP.')
      return
    }
    message('Finding nearby stores…')
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        locate([c.latitude, c.longitude])
        message('')
      },
      () => message('Location unavailable. Showing the selected ZIP.'),
      { timeout: 9000 },
    )
  }
  const centre = pos ?? (area ? [area.lat, area.lon] : undefined)
  // With no ZIP, the distances the checker published.
  const dist = (s: Store) =>
    centre ? 69 * Math.hypot(s.lat - centre[0], Math.cos((centre[0] * Math.PI) / 180) * (s.lon - centre[1])) : s.distance
  const stores = (data?.stores || [])
    .filter((s) => dist(s) <= Number(radius))
    .sort((a, b) => Number(favorites.saved.includes(b.id)) - Number(favorites.saved.includes(a.id)) || dist(a) - dist(b))
  const fresh = (i: Item) => status(i, now) === 'Likely restock'
  const rows = stores
    .map((s) => ({
      ...s,
      items: s.items
        .filter(
          (i) =>
            mode === 'all' ||
            (mode === 'rises'
              ? fresh(i)
              : ['Reported', 'Checking rise', 'Likely restock'].includes(status(i, now))),
        )
        .sort((a, b) => Number(fresh(b)) - Number(fresh(a))),
    }))
    .filter((s) => s.items.length)
  return (
    <section className="stock">
      <a href={base} className="link">
        ← Discover
      </a>
      <p className="eyebrow">Nearby stores · Pokémon</p>
      <h1>Local stock</h1>
      <form
        className="zipForm"
        onSubmit={(e) => {
          e.preventDefault()
          searchArea(search)
        }}
      >
        <input
          aria-label="ZIP code"
          value={search}
          inputMode="numeric"
          pattern="[0-9]{5}"
          placeholder="ZIP code"
          maxLength={5}
          onChange={(e) => edit(e.currentTarget.value.replace(/[^0-9]/g, ''))}
        />
        <button type="submit" className="primary">
          Search ZIP
        </button>
        <Segments
          items={[
            ['10', '10 mi'],
            ['25', '25 mi'],
            ['50', '50 mi'],
          ]}
          value={radius}
          set={(v) => {
            localStorage.setItem('stock.radius', v)
            change(v)
            filter('all')
          }}
        />
        <button type="button" className="secondary" onClick={near}>
          <LocateFixed size={16} />
          {pos ? 'Reset' : 'Near me'}
        </button>
      </form>
      <p role="status">
        {issue ||
          (pos ? 'Sorted by distance from you.' : area ? area.city + ', ' + area.state + ' ' + zip : 'All checked stores')}
        {data && (
          <>
            {' '}
            · {stores.length} stores · Latest check {new Date(data.at).toLocaleString()}
          </>
        )}
      </p>
      {favorites.controls}
      {data && stores.length > 0 && (
        <History
          key={zip + radius}
          data={{ ...data, stores, events: data.events?.filter((e) => stores.some((s) => s.id === e.store)) }}
        />
      )}
      {data && !stores.length && (
        <p>No stores found within {radius} miles. Try a nearby ZIP or expand the radius.</p>
      )}
      <Segments
        items={[
          ['all', 'All products'],
          ['stock', 'Above usual'],
          ['rises', 'Restocks'],
        ]}
        value={mode}
        set={filter}
      />
      <details>
        <summary>How we spot restocks</summary>
        <p>
          Stores near the checked area are read every 15 minutes or so. An increase is a count that went up
          between two checks. Counts the checker doesn’t trust are left out. Check before driving.
        </p>
      </details>
      {err && (
        <p role="status">
          {err} {data && 'Showing the last check.'}
        </p>
      )}
      {!data && !err && <p>Checking stores…</p>}
      {data && stores.length > 0 && !rows.length && (
        <p>
          {mode === 'rises'
            ? 'No increases in the last six hours.'
            : 'No listings above usual counts.'}
        </p>
      )}
      <div className="shops">
        {rows.map((s) => (
          <article key={s.id}>
            <p className="meta">
              {s.chain} · #{s.number} · {s.zip} · {dist(s).toFixed(1)} mi
            </p>
            <div className="favLine">
              <h3>
                <a className="storeLink" href={storeUrl(s.id)}>
                  {s.address}
                  <small>
                    <ChartNoAxesCombined size={15} /> View inventory history →
                  </small>
                </a>
              </h3>
              {favorites.star(s)}
            </div>
            {s.items.map((i) => (
              <a
                href={storeUrl(s.id) + '?upc=' + encodeURIComponent(i.upc)}
                key={i.upc}
                className="reading"
                data-status={status(i, now)}
              >
                <span>
                  {i.name}
                </span>
                <span>
                  {status(i, now) === 'Stale'
                    ? i.state
                      ? 'Last known · ' +
                        new Date(i.state.at).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : 'Unavailable'
                    : status(i, now)}
                  {fresh(i) && ' +' + (i.state!.count - i.state!.rise!.from)}
                  {i.state?.floor ? <small>Usual {i.state.floor}</small> : null}
                </span>
                <strong>{i.state?.count ?? '—'}</strong>
              </a>
            ))}
          </article>
        ))}
      </div>
      <p className="meta">
        Only stores within {data?.radius ?? 50} miles of the checked area are tracked, so a ZIP farther away
        shows none. <a href={base + 'stock?classic'}>Search by product and more filters</a>
      </p>
      <p className="meta">
        ZIP coordinates from{' '}
        <a href="https://www.geonames.org/" rel="noreferrer">
          GeoNames
        </a>{' '}
        · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Distances are straight-line
        estimates.
      </p>
    </section>
  )
}
