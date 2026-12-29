// Answers the Studio Stock screen from the stock.json this repository already publishes (the same
// file the iPhone app reads). Only the stores the scheduled check covers are in it.
import type { StockDoc } from '../lib/stock'

const REPO = import.meta.env.VITE_REPO as string | undefined
const STOCK_URL =
  (import.meta.env.VITE_STOCK_URL as string | undefined) ??
  (REPO ? `https://raw.githubusercontent.com/${REPO}/stock/stock.json` : `${import.meta.env.BASE_URL}data/stock.json`)

async function doc(signal: AbortSignal): Promise<StockDoc> {
  const r = await fetch(STOCK_URL, { cache: 'no-cache', signal })
  if (!r.ok) throw Error('Couldn’t reach the store directory. Try again.')
  return r.json()
}

/** Every tracked store in the Studio screen's shape, with the increases each one recorded. */
export async function stockData(signal: AbortSignal) {
  const d = await doc(signal)
  const products = new Map(d.products.map((p) => [p.id, p]))
  const events: { at: number; store: string; items: string[] }[] = []
  let startedAt = d.updatedAt
  const stores = d.stores.map((s) => {
    const checked = d.chains[s.chain]?.checkedAt ?? d.updatedAt
    const items = d.stock
      // Counts the checker doesn't trust stay out, as on the current page.
      .filter((e) => e.s === s.id && !(e.in && e.rel?.ok === false) && products.has(e.p))
      .map((e) => {
        const count = e.in ? (e.qty ?? 1) : 0
        // The log holds what the store said. Take the same standing count off it that was taken off the
        // current figure, or the graph shows a drop that never happened.
        const said = (e as { said?: { qty: number | null } }).said
        const off = e.phantom && said?.qty != null ? said.qty - count : 0
        const log = e.log.map(([at, n]) => [at, Math.max(0, n - off)] as [number, number])
        let rise: { at: number; from: number } | undefined
        log.forEach(([at, count], i) => {
          startedAt = Math.min(startedAt, at)
          const from = log[i - 1]?.[1]
          if (from == null || count <= from) return
          rise = { at, from }
          events.push({ at, store: s.id, items: [e.p] })
        })
        // The count as it stands at the last check, after the recorded changes.
        const history: [number, number][] = [...log, [checked, count] as [number, number]]
        return { upc: e.p, name: products.get(e.p)!.name, history, state: { at: checked, count, floor: 0, rise } }
      })
    return {
      id: s.id, address: s.address ?? s.name, zip: s.zip ?? '', city: s.city ?? '', chain: d.chains[s.chain]?.name ?? s.chain,
      number: s.number, lat: s.lat ?? 0, lon: s.lng ?? 0, distance: s.distance ?? 0, items,
    }
  })
  events.sort((a, b) => a.at - b.at)
  return { at: d.updatedAt, stores: stores.filter((s) => s.items.length), events, startedAt, radius: d.radius }
}

/** ZIP → [city, state, lat, lon] (GeoNames, CC BY 4.0). Loaded only when someone searches a ZIP. */
export async function place(zip: string): Promise<[string, string, number, number] | undefined> {
  const r = await fetch(import.meta.env.BASE_URL + 'us-zips.json')
  if (!r.ok) throw Error('Couldn’t look up that ZIP. Try again.')
  return (await r.json())[zip]
}
