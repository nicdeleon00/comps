// Presents this browser's saved cards (the same storage the iPhone app syncs with) as the
// Studio screens' "Book", and writes back only what a screen actually changed.
import type { Book, Lot, Sale, Condition } from './model.ts'
import { markDirty, markDataChanged } from '../lib/sync'
import { loadSales, saveSale, type Sale as Stored } from '../lib/sales'

type Holding = Record<string, any> & { id: string; cardId: string; deleted?: boolean }
type Watch = { cardId: string; variant?: string | null; target?: number | null; [k: string]: any }
type Price = (card: string, variant: string | null) => { raw: number | null; g9: number | null; psa10: number | null; variant: string }

const read = <T,>(k: string, d: T): T => {
  const v = localStorage.getItem(`comps.${k}`)
  return v ? (JSON.parse(v) as T) : d
}
const write = (k: string, v: unknown) => localStorage.setItem(`comps.${k}`, JSON.stringify(v))
export const product = (cardId: string) => (/^tcg:\d+$/.test(cardId) ? Number(cardId.slice(4)) : null)
const toCents = (v: unknown) => (v == null || v === '' ? undefined : Math.round(Number(v) * 100))
const dollars = (v?: number) => (v == null ? null : v / 100)
const binders = (): { id: string; name: string; createdAt: number; order: number }[] => {
  const b = read<Record<string, any>>('settings', {}).binders
  return Array.isArray(b) ? b : []
}

function lotOf(h: Holding, price: Price): Lot {
  const p = price(h.cardId, h.variant)
  const g = Number(h.grade)
  // Published graded prices only; any other grade has no market price (never estimated).
  const graded = h.grader ? (g >= 10 ? p.psa10 : g >= 9 ? p.g9 : null) : null
  return {
    id: h.id,
    product: product(h.cardId)!,
    variant: h.variant ?? p.variant,
    condition: h.grader ? 'Graded' : h.variant === 'sealed' ? 'Sealed' : ((h.condition || 'NM') as Condition),
    grade: h.grader ? `${h.grader} ${h.grade ?? ''}`.trim() : '',
    value: toCents(h.customValue),
    market: h.language === 'zh' ? null : h.grader ? (toCents(graded) ?? null) : undefined,
    paid: toCents(h.costBasis),
    count: h.quantity || 1,
    binder: binders().find((b) => b.id === h.binderId)?.name ?? 'Main',
    added: h.createdAt ?? h.updatedAt ?? 0,
  }
}

export function readBook(price: Price, pins: string[]): Book {
  const lots = read<Holding[]>('holdings', [])
    .filter((h) => !h.deleted && product(h.cardId) != null)
    .map((h) => lotOf(h, price))
  const watch: Book['watch'] = {}
  for (const w of read<Watch[]>('watchlist', [])) {
    const id = product(w.cardId)
    if (id != null) watch[id] = toCents(w.target) ?? 0
  }
  const sales: Sale[] = read<Stored[]>('sales', [])
    .filter((s) => !s.deleted && product(s.card_id) != null)
    .map((s) => ({
      id: s.id,
      date: Date.parse(s.sold_at) || s.created_at,
      gross: Math.round(s.price * s.quantity * 100),
      fees: Math.round(s.fees * 100),
      lot: {
        id: s.id, product: product(s.card_id)!, variant: s.variant ?? 'normal',
        condition: s.grader ? 'Graded' : s.variant === 'sealed' ? 'Sealed' : (s.condition as Condition),
        grade: s.grader ? `${s.grader} ${s.grade ?? ''}`.trim() : '', paid: toCents(s.cost), count: s.quantity, binder: 'Main', added: s.created_at,
      },
    }))
    .sort((a, b) => b.date - a.date)
  return { version: 1, lots, watch, sales, pins }
}

export const refreshSales = () => loadSales().then(() => {})

type Name = (id: number) => { name: string; set: string; number: string; image: string | null; sealed: boolean }

function splitGrade(grade: string) {
  const m = /^\s*([A-Za-z]+)\s*(.*)$/.exec(grade)
  return m ? { grader: m[1].toUpperCase(), grade: m[2].trim() || null } : { grader: 'PSA', grade: grade.trim() || null }
}

function binderId(name: string): string | null {
  if (!name || name.toLowerCase() === 'main') return null
  const all = binders()
  const found = all.find((b) => b.name.toLowerCase() === name.toLowerCase())
  if (found) return found.id
  const made = { id: crypto.randomUUID(), name, createdAt: Date.now(), order: all.length }
  write('settings', { ...read('settings', {}), binders: [...all, made] })
  markDataChanged()
  return made.id
}

/** Only the fields the Studio screen changed, so notes, language and dates survive an edit. */
function patchOf(before: Lot | undefined, l: Lot) {
  const changed = <K extends keyof Lot>(k: K) => !before || before[k] !== l[k]
  const out: Record<string, unknown> = {}
  if (changed('variant')) out.variant = l.variant
  if (changed('condition') || changed('grade')) {
    if (l.condition === 'Graded') Object.assign(out, splitGrade(l.grade), { condition: 'NM' })
    else Object.assign(out, { grader: null, grade: null, condition: l.condition === 'Sealed' ? 'NM' : l.condition })
  }
  if (changed('count')) out.quantity = l.count
  if (changed('paid')) out.costBasis = dollars(l.paid)
  if (changed('value')) out.customValue = dollars(l.value)
  if (changed('binder')) out.binderId = binderId(l.binder)
  return out
}

/** Applies the difference between two Books to storage. */
export function writeBook(before: Book, after: Book, name: Name) {
  const now = Date.now()
  const old = new Map(before.lots.map((l) => [l.id, l]))
  const next = new Map(after.lots.map((l) => [l.id, l]))
  const rows = read<Holding[]>('holdings', [])
  const dirty: string[] = []
  const out = rows.map((h) => {
    const was = old.get(h.id)
    if (!was) return h
    const is = next.get(h.id)
    if (!is) {
      dirty.push(h.id)
      return { ...h, deleted: true, updatedAt: now }
    }
    const patch = patchOf(was, is)
    if (!Object.keys(patch).length) return h
    dirty.push(h.id)
    return { ...h, ...patch, updatedAt: now }
  })
  for (const l of after.lots) {
    if (old.has(l.id)) continue
    const p = name(l.product)
    dirty.push(l.id)
    out.push({
      id: l.id, cardId: `tcg:${l.product}`, game: 'pokemon', name: p.name, setName: p.set || null, number: p.number || null, image: p.image,
      grader: null, grade: null, language: null, customValue: null, costBasis: null, notes: null, acquiredAt: new Date().toISOString().slice(0, 10),
      createdAt: now, updatedAt: now, ...patchOf(undefined, l),
    } as Holding)
  }

  const oldSales = new Set(before.sales.map((s) => s.id))
  const newSales = new Set(after.sales.map((s) => s.id))
  // Sales first: if storage fails here, no cards have been removed yet.
  for (const s of after.sales) {
    if (oldSales.has(s.id)) continue
    const h = rows.find((x) => x.id === s.lot.id)
    const p = name(s.lot.product)
    saveSale({
      id: s.id, card_id: `tcg:${s.lot.product}`, name: h?.name ?? p.name, set_name: h?.setName ?? (p.set || null), number: h?.number ?? (p.number || null),
      image: h?.image ?? p.image, variant: s.lot.variant, grader: h?.grader ?? null, grade: h?.grade ?? null, condition: h?.condition ?? 'NM',
      language: h?.language ?? null, quantity: s.lot.count, price: s.gross / 100 / s.lot.count, fees: s.fees / 100, cost: h?.costBasis ?? null,
      sold_at: new Date(s.date).toISOString().slice(0, 10), created_at: s.date, deleted: false,
    })
  }
  for (const s of read<Stored[]>('sales', [])) if (oldSales.has(s.id) && !newSales.has(s.id)) saveSale({ ...s, deleted: true })

  if (dirty.length) {
    write('holdings', out)
    markDirty(dirty)
  }

  const watch = read<Watch[]>('watchlist', [])
  let watched = watch.flatMap((w) => {
    const id = product(w.cardId)
    if (id == null || !(id in before.watch)) return [w]
    if (!(id in after.watch)) return []
    if (after.watch[id] === before.watch[id]) return [w]
    return [{ ...w, target: after.watch[id] ? after.watch[id] / 100 : null }]
  })
  for (const [k, v] of Object.entries(after.watch))
    if (!(k in before.watch))
      watched.push({ cardId: `tcg:${k}`, variant: name(Number(k)).sealed ? 'sealed' : null, target: v ? v / 100 : null, createdAt: now })
  if (JSON.stringify(watched) !== JSON.stringify(watch)) {
    write('watchlist', watched)
    markDataChanged()
  }
}
