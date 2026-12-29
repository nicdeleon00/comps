import { createContext, useContext, useState, useRef, useEffect, useId } from 'react'
import type { ReactNode } from 'react'
import { Star, ArrowDownRight, ArrowUpRight, X, ImageOff } from 'lucide-react'
import { title, money, quote, cents } from './model.ts'
import type { Book, Lot, Product, Point } from './model.ts'
import type { Market } from './feed.ts'

export type Panel =
  'search' | 'deals' | 'movers' | 'alerts' | 'tradeGive' | 'tradeGet' | null
type Shared = Market & {
  book: Book
  save: (b: Book, why?: string) => void
  notice: (s: string) => void
  open: (p: Product, v?: string) => void
  edit: (l: Lot) => void
  panel: (p: Panel) => void
  go: (route: string) => void
}
export const Context = createContext<Shared>(null!)
export const useApp = () => useContext(Context)
export function Photo({ p, big = false }: { p: Product; big?: boolean }) {
  const [failed, set] = useState<number>()
  return failed === p.id ? (
    <span className="missing">
      <ImageOff />
      {p.number || p.rarity}
    </span>
  ) : (
    <img
      className={'photo ' + p.type}
      src={'https://tcgplayer-cdn.tcgplayer.com/product/' + p.id + (big ? '_400w' : '_200w') + '.jpg'}
      alt={p.name}
      onError={() => set(p.id)}
      loading={big ? 'eager' : 'lazy'}
    />
  )
}
export function Delta({ value, days }: { value?: number | null; days?: number }) {
  if (value == null) return null
  const Icon = value >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className={'delta ' + (value > 0 ? 'up' : value < 0 ? 'down' : 'flat')}>
      {value !== 0 && <Icon size={15} strokeWidth={2.6} />}
      {Math.abs(value * 100).toFixed(1)}%{days ? <small>{days}D</small> : null}
    </span>
  )
}
export function Watch({ p }: { p: Product }) {
  const { book, save } = useApp(),
    active = p.id in book.watch
  function toggle() {
    const watch = { ...book.watch }
    if (active) delete watch[p.id]
    else watch[p.id] = 0
    save({ ...book, watch }, active ? 'Removed from watchlist' : 'Added to watchlist')
  }
  return (
    <button
      className={'icon watch ' + (active ? 'on' : '')}
      onClick={toggle}
      aria-pressed={active}
      title={active ? 'Remove from watchlist' : 'Add to watchlist'}
    >
      <Star size={19} fill={active ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Meta({ p }: { p: Product }) {
  return (
    <span className="meta">
      {p.type === 'ja' ? 'JP · ' : ''}
      {p.set}
      {p.number ? ' · ' + p.number : ''}
    </span>
  )
}
export function Tile({ p }: { p: Product }) {
  const { open, book } = useApp()
  return (
    <div className={'tile ' + (p.id in book.watch ? 'starred' : '')}>
      <button className="tileMain" onClick={() => open(p)}>
        <div className="print">
          <Photo p={p} />
        </div>
        <strong>{title(p)}</strong>
        <Meta p={p} />
        <div className="priceLine">
          <b>{money(quote(p))}</b>
          <Delta value={p.variants[0][4]} />
        </div>
      </button>
      <Watch p={p} />
    </div>
  )
}
export function Row({
  p,
  children,
  onClick,
  sub,
}: {
  p: Product
  children?: ReactNode
  onClick?: () => void
  sub?: string
}) {
  const { open } = useApp()
  return (
    <button className="row" onClick={onClick || (() => open(p))}>
      <Photo p={p} />
      <div className="grow">
        <strong>{title(p)}</strong>
        {sub ? <span className="meta">{sub}</span> : <Meta p={p} />}
      </div>
      {children || <b>{money(quote(p))}</b>}
    </button>
  )
}
export function Dialog({
  name,
  close,
  children,
  wide = false,
}: {
  name: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={name}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalBody">
        <button title="Close" className="icon close" onClick={close}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({ heading, body, children }: { heading: string; body: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <img src={import.meta.env.BASE_URL + 'mark.svg'} width="44" alt="" />
      <h2>{heading}</h2>
      <p>{body}</p>
      {children}
    </div>
  )
}
export function Segments<T extends string>({
  items,
  set,
  value,
}: {
  items: [T, string][]
  set: (v: T) => void
  value: T
}) {
  return (
    <div className="segments">
      {items.map(([k, s]) => (
        <button type="button" key={k} aria-pressed={value === k} onClick={() => set(k)}>
          {s}
        </button>
      ))}
    </div>
  )
}
export function Chart({ data, tiny = false }: { data: Point[]; tiny?: boolean }) {
  const [cursor, set] = useState<number | null>(null),
    id = useId()
  if (data.length < 2) return tiny ? null : <p className="noChart">No history for this printing yet.</p>
  const values = data.map((x) => x[1]),
    low = Math.min(...values),
    high = Math.max(...values)
  const times = data.map((d) => Date.parse(d[0]))
  const xy = values.map((v, i) => [
    ((times[i] - times[0]) / (times.at(-1)! - times[0] || 1)) * 400,
    high === low ? 52 : 96 - (88 * (v - low)) / (high - low),
  ])
  const i = Math.min(cursor ?? data.length - 1, data.length - 1)
  const path = 'M' + xy.map((a) => a.join(',')).join(' L')
  return (
    <div className={(tiny ? 'spark' : 'chart') + (values.at(-1)! >= values[0] ? ' up' : ' down')}>
      {!tiny && (
        <div className="axis">
          <span>{data[i][0]}</span>
          <b>{money(cents(data[i][1]))}</b>
        </div>
      )}
      <svg
        viewBox="0 0 400 106"
        role="img"
        aria-label={'Price from ' + money(cents(values[0])) + ' to ' + money(cents(values.at(-1)))}
        preserveAspectRatio="none"
        onPointerLeave={() => set(null)}
        onPointerMove={(e) => {
          if (tiny) return
          const r = e.currentTarget.getBoundingClientRect(),
            x = ((e.clientX - r.left) * 400) / r.width
          set(xy.reduce((best, a, j) => (Math.abs(a[0] - x) < Math.abs(xy[best][0] - x) ? j : best), 0))
        }}
      >
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".22" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path fill={'url(#' + id + ')'} d={path + ' L400 106 L0 106Z'} />
        <path
          stroke="currentColor"
          strokeWidth={tiny ? 1.65 : 2.4}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          fill="none"
          d={path}
        />
        {!tiny && (
          <>
            <line x1={xy[i][0]} x2={xy[i][0]} y2={106} stroke="currentColor" opacity=".5" />
            <circle cx={xy[i][0]} cy={xy[i][1]} r="3.5" fill="currentColor" />
          </>
        )}
      </svg>
      {!tiny && (
        <div className="axis">
          <span>{data[0][0]}</span>
          <span>{data.at(-1)![0]}</span>
        </div>
      )}
    </div>
  )
}
