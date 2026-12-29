export type Condition = 'NM' | 'LP' | 'MP' | 'HP' | 'DMG' | 'Graded' | 'Sealed'
export const conditions: Condition[] = ['NM', 'LP', 'MP', 'HP', 'DMG', 'Graded']
export type Printing = [
  string,
  number | null,
  number | null,
  number | null,
  number | null,
  Partial<Record<Condition, number>>?,
]
export type Category = 'en' | 'ja' | 'sealed'
export type Product = {
  id: number
  name: string
  set: string
  setID: string
  code: string
  year: string
  number: string
  rarity: string
  type: Category
  variants: Printing[]
  key: string
}
export type Point = [string, number]
export type Board = Record<'spotlight' | 'en' | 'ja' | 'sealed' | 'movers' | 'sets' | 'art', number[]> & {
  history: Record<string, Record<string, Point[]>>
}
export type Lot = {
  id: string
  product: number
  variant: string
  condition: Condition
  grade: string
  value?: number
  /** Graded market price (null: none published). Not saved. */
  market?: number | null
  paid?: number
  count: number
  binder: string
  added: number
}
export type Sale = { id: string; lot: Lot; gross: number; fees: number; date: number }
export type Book = {
  version: 1
  lots: Lot[]
  watch: Record<string, number>
  sales: Sale[]
  still?: boolean
  pins?: string[]
  theme?: string
}
export type Deal = {
  card: { id: string }
  price: number
  value: number
  discount: number
  variant: string
  variantLabel: string
  kind: string
}
export type IndexFile = {
  updatedAt: number
  priceSwitchDay?: string
  sets: Record<string, [string, string, string, string | null, number]>
  cards: [number, string, string, string | null, string | null, string | null, Printing[]][]
}
export type BoxFile = { items: [number, string, string, string, number][] }
export function emptyBook(): Book {
  return { version: 1, lots: [], watch: {}, sales: [] }
}
export function cents(amount: number | null | undefined) {
  return amount == null || !Number.isFinite(amount) ? undefined : Math.round(amount * 100)
}
export function inputMoney(s: string) {
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(s.trim())) return undefined
  const [a, b = ''] = s.trim().split('.')
  return Number(a) * 100 + Number(b.padEnd(2, '0'))
}
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export const money = (v?: number) => (v == null ? '—' : usd.format(v / 100))
export const title = (p: Product) =>
  p.name.replace(/\s+\((Alternate|Secret|Team Plasma|Full Art|Extended Art).*\)$/i, '')
export const finish = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (l) => l.toUpperCase())
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export function catalog(en: IndexFile, ja: IndexFile, boxes: BoxFile) {
  const map = new Map<number, Product>()
  function insert(
    id: number,
    type: Category,
    name: string,
    sid: string,
    num: string,
    rarity: string,
    prints: Printing[],
    idx: IndexFile,
  ) {
    const [set, code, , date] = idx.sets[sid] || ['Other', '', null, null]
    map.set(id, {
      id,
      type,
      name,
      set,
      code: code || '',
      setID: sid,
      year: date?.slice(0, 4) || '',
      number: num,
      rarity,
      variants: prints.length ? prints : [['unpriced', null, null, null, null]],
      key: normalize([name, num, set, code, rarity, id].join(' ')),
    })
  }
  for (const idx of [en, ja])
    for (const [id, name, sid, n, total, r, vs] of idx.cards)
      insert(id, idx === ja ? 'ja' : 'en', name, sid, [n, total].filter(Boolean).join('/'), r || '', vs, idx)
  for (const [id, name, kind, sid, price] of boxes.items)
    insert(id, 'sealed', name, sid, '', kind, [['sealed', price, null, null, null]], en)
  return map
}
export function findProducts(products: Product[], query: string, filter: Category | 'all', max = 60) {
  const tokens = normalize(query).split(' ').filter(Boolean)
  const phrase = tokens.join(' ')
  const rank = (p: Product) =>
    (p.type === 'en' ? 1 : 0) +
    (p.variants[0][1] || 0) * 0.000001 +
    (normalize(p.name) === phrase ? 12 : 0) +
    (p.key.startsWith(tokens[0]) ? 5 : 0) +
    (tokens.includes(p.number.split('/')[0]) ? 9 : 0) +
    (p.set.includes('Jumbo') ? -3 : 0)
  const hits = products.filter(
    (p) => (filter === 'all' || filter === p.type) && tokens.every((t) => p.key.includes(t)),
  )
  if (tokens.length) {
    const scores = new Map(hits.map((p) => [p.id, rank(p)]))
    hits.sort((a, b) => scores.get(b.id)! - scores.get(a.id)!)
  }
  return hits.slice(0, max)
}
export function quote(p: Product | undefined, lot?: Lot) {
  if (lot?.value != null) return lot.value
  if (lot?.market !== undefined) return lot.market ?? undefined
  if (lot?.condition === 'Graded') return undefined
  const v = lot ? (p?.variants.find((x) => x[0] === lot.variant) ?? p?.variants[0]) : p?.variants[0]
  if (!v) return
  // The nearest published condition price, else Near Mint.
  return cents(lot && !['NM', 'Sealed'].includes(lot.condition) ? (v[5]?.[lot.condition] ?? v[1]) : v[1])
}
export function totals(lots: Lot[], map: Map<number, Product>) {
  let price = 0,
    count = 0,
    gain = 0,
    unknown = 0,
    basis = 0
  for (const l of lots) {
    count += l.count
    const q = quote(map.get(l.product), l)
    if (q == null) {
      unknown += l.count
      continue
    }
    price += q * l.count
    if (l.paid != null) {
      gain += (q - l.paid) * l.count
      basis += l.count
    }
  }
  return { price, count, gain, unknown, basis }
}
export function sell(b: Book, id: string, n: number, gross: number, fees: number): Book {
  const l = b.lots.find((l) => l.id === id)
  if (
    !l ||
    !Number.isInteger(n) ||
    n < 1 ||
    n > l.count ||
    ![gross, fees].every((m) => Number.isSafeInteger(m) && m >= 0)
  )
    throw Error('Check quantity and sale amounts.')
  return {
    ...b,
    lots: b.lots.map((x) => (x === l ? { ...l, count: l.count - n } : x)).filter((x) => x.count > 0),
    sales: [{ id: crypto.randomUUID(), date: Date.now(), lot: { ...l, count: n }, gross, fees }, ...b.sales],
  }
}
export function undo(b: Book, id: string): Book {
  const sale = b.sales.find((x) => x.id === id)
  if (!sale) return b
  return {
    ...b,
    sales: b.sales.filter((x) => x !== sale),
    lots: [{ ...sale.lot, id: crypto.randomUUID() }, ...b.lots],
  }
}
export function windowed(history: Point[], days: number) {
  if (!history.length || !days) return history
  const end = Date.parse(history.at(-1)![0])
  return history.filter(([date]) => Date.parse(date) >= end - days * 86400000)
}
export function movement(points: Point[]) {
  if (points.length < 2 || !points[0][1]) return
  return points.at(-1)![1] / points[0][1] - 1
}
export function csv(rows: (string | number | undefined)[][]) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let s = String(cell ?? '')
          if (typeof cell === 'string' && /^[\s=+@-]/.test(s)) s = "'" + s
          return '"' + s.replaceAll('"', '""') + '"'
        })
        .join(','),
    )
    .join('\r\n')
}
