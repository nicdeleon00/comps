import { catalog } from './model.ts'
import type { IndexFile, BoxFile, Deal, Point, Product, Board } from './model.ts'
const api = 'https://openapi.tcgtracking.com/v1/'
const data = import.meta.env.BASE_URL + 'data/'
async function json(url: string) {
  const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw Error('Feed unavailable')
  return r.json()
}
export async function load() {
  const [en, ja, boxes, deals] = (await Promise.all(
    ['index', 'index-ja', 'sealed', 'deals'].map((k) => json(data + k + '.json')),
  )) as [IndexFile, IndexFile, BoxFile, { items: Deal[] }]
  const products = catalog(en, ja, boxes)
  const all = Array.from(products.values())
  const sets = new Map<string, Product[]>()
  all.forEach((p) => {
    if (!sets.has(p.setID)) sets.set(p.setID, [])
    sets.get(p.setID)!.push(p)
  })
  // Published with the prices; the simple rule below covers a publish that doesn't have it yet.
  const published = (await json(data + 'board.json').catch(() => null)) as Board | null
  const fallback = boardOf(all)
  const board = published ? { ...fallback, ...published, art: [] } : fallback
  for (const k of ['spotlight', 'movers', 'en', 'ja', 'sealed', 'sets'] as const) {
    board[k] = board[k].filter((id) => products.has(id))
    if (!board[k].length) board[k] = fallback[k]
  }
  return { products, all, sets, board, deals: deals.items, date: en.updatedAt, switchDay: en.priceSwitchDay }
}
/** The featured lists, picked here from published prices. */
function boardOf(all: Product[]): Board {
  const price = (p: Product) => p.variants[0][1] ?? 0
  const top = (xs: Product[], by: (p: Product) => number, n: number) => [...xs].sort((a, b) => by(b) - by(a)).slice(0, n).map((p) => p.id)
  const en = all.filter((p) => p.type === 'en' && !p.set.includes('Jumbo'))
  const move = (p: Product) => Math.abs(p.variants[0][4] ?? 0)
  const chase = top(en, price, 12)
  return {
    spotlight: top(en.filter((p) => price(p) >= 5), move, 4),
    movers: top(en.filter((p) => price(p) >= 20), move, 12),
    en: chase,
    ja: top(all.filter((p) => p.type === 'ja'), price, 12),
    sealed: top(all.filter((p) => p.type === 'sealed'), price, 12),
    sets: top(en.filter((p) => chase.includes(p.id)), (p) => Number(p.year), 3),
    art: [],
    history: {},
  }
}
export type Market = Awaited<ReturnType<typeof load>>
const shards = new Map<string, Promise<any>>()
function cached(url: string) {
  if (!shards.has(url)) {
    if (shards.size > 18) shards.delete(shards.keys().next().value!)
    shards.set(url, json(url).catch((e) => { shards.delete(url); throw e }))
  }
  return shards.get(url)!
}
export async function historyFor(p: Product, key: string): Promise<Point[]> {
  const doc = await cached(data + 'cards/' + (p.id % 128) + '.json')
  const rows: [string, number | null][] = doc.cards['tcg:' + p.id]?.history?.[key] ?? []
  return rows.filter((r): r is Point => r[1] != null).map((r) => [r[0], r[1]])
}
export async function offersFor(p: Product): Promise<{ finish: string; market: number; low: number }[]> {
  const data = await cached(api + (p.type === 'ja' ? 85 : 3) + '/sets/' + p.setID + '/pricing')
  const offers: Record<string, { market: number; low: number }> = data.prices[p.id]?.tcg || {}
  return Object.entries(offers).map(([finish, price]) => ({ finish, ...price }))
}
