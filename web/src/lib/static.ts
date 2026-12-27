// Static mode (GitHub Pages): answers the same /api/... requests the server
// would, from JSON files published by the scheduled refresh, plus this
// browser's own collection, watchlist and settings in localStorage.

import { gradeEV } from './grading';
import { conditionPrice } from './conditions';
import { markDirty, markDataChanged } from './sync';
import type { Card, Costs, Deal, Holding, Spread } from './types';
import { isJumbo } from './format';
import { matchRow, indexSealed, indexCatalog, type FileRow, type Catalog, type CatalogIndex } from './csvImport';
import { searchSealed } from './sealedSearch.ts';

const BASE = import.meta.env.BASE_URL;
const files = new Map<string, Promise<any>>();

function file<T = any>(name: string): Promise<T> {
  let p = files.get(name);
  if (!p) {
    p = fetch(`${BASE}data/${name}`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw Object.assign(new Error(r.status === 404 ? 'not found' : `HTTP ${r.status}`), { status: r.status });
      return r.json();
    });
    p.catch(() => files.delete(name));
    files.set(name, p);
  }
  return p;
}

// ---------------------------------------------------------------- sealed products
/** [productId, name, type, setId, market, lowestAsk, image]. Market is null when TCGplayer has no market price. */
export type SealedItem = [number, string, string, string, number | null, number | null, string | null, (number | null)?];
export type SealedDoc = { updatedAt: number; items: SealedItem[]; unpriced?: SealedItem[] };
/** Sealed products (sealed.json). Rejects when the file isn't published yet. */
export const sealedDoc = () => file<SealedDoc>('sealed.json');
/** Saved daily prices of one sealed product, oldest first. Empty until the first refresh has saved one. */
export const sealedHistory = async (id: string): Promise<[string, number][]> => {
  try { return (await file<{ items: Record<string, [string, number][]> }>(`sealed/${shardOf(`tcg:${id}`)}.json`)).items[id] ?? []; } catch { return []; }
};
/** Set names for the sealed list, from the card index. */
export async function sealedSetNames(): Promise<Record<string, string>> {
  const { idx } = await index();
  return Object.fromEntries(Object.entries(idx.sets).map(([id, v]) => [id, v[0]]));
}

// ---------------------------------------------------------------- local store
const LS = {
  get<T>(k: string, d: T): T {
    try { const v = localStorage.getItem(`comps.${k}`); return v ? (JSON.parse(v) as T) : d; } catch { return d; }
  },
  set(k: string, v: unknown) {
    try { localStorage.setItem(`comps.${k}`, JSON.stringify(v)); } catch {}
  },
};

const DEFAULT_SETTINGS = { gradingFee: 25, gradingShipping: 5, sellFeePct: 13.25, sellFixed: 0.4 };
const localSettings = () => ({ ...DEFAULT_SETTINGS, ...LS.get<Record<string, number>>('settings', {}) });
const costs = (): Costs => {
  const s = localSettings();
  return { fee: Number(s.gradingFee) || 0, shipping: Number(s.gradingShipping) || 0, sellFeePct: (Number(s.sellFeePct) || 0) / 100, sellFixed: Number(s.sellFixed) || 0 };
};

// ---------------------------------------------------------------- catalog index
/** Printing: [variant, raw (Near Mint), g9, psa10, change7d, real prices by condition when known]. */
type IndexVariant = [string, number | null, number | null, number | null, number | null, Record<string, number>?];
/** The 8th entry is set for sealed products only (they aren't in the card index). */
type IndexRow = [number, string, string, string | null, string | null, string | null, IndexVariant[], { type: string; image: string | null }?];
type Index = { changeSince?: string; updatedAt: number; imageBase: string; sets: Record<string, [string, string | null, string, string | null]>; cards: IndexRow[] };

let indexMap: Promise<{ idx: Index; byId: Map<string, IndexRow> }> | null = null;
/** English cards (Master Sets, deals and the market use these). */
function index() {
  if (!indexMap) indexMap = file<Index>('index.json').then((idx) => ({ idx, byId: new Map(idx.cards.map((r) => [`tcg:${r[0]}`, r])) }));
  return indexMap;
}

let japanMap: Promise<Index> | null = null;
/** Japanese cards (index-ja.json), with every set labeled "(Japanese)". Empty if the file isn't there yet. */
function japan() {
  if (!japanMap) {
    japanMap = file<Index>('index-ja.json').then((idx) => {
      for (const id of Object.keys(idx.sets)) idx.sets[id] = [`${idx.sets[id][0]} (Japanese)`, ...idx.sets[id].slice(1)] as Index['sets'][string];
      return idx;
    }).catch(() => ({ updatedAt: 0, imageBase: '', sets: {}, cards: [] }));
  }
  return japanMap;
}

let importMap: Promise<{ en: CatalogIndex; ja: CatalogIndex; sealed: ReturnType<typeof indexSealed> }> | null = null;
/** Lookups for matching CSV rows (built once, on the first import). */
function importIndexes() {
  if (!importMap) importMap = Promise.all([index(), japan(), sealedItems()]).then(([en, ja, boxes]) => ({ en: indexCatalog(en.idx as unknown as Catalog), ja: indexCatalog(ja as unknown as Catalog), sealed: indexSealed(boxes, en.idx.sets) }));
  return importMap;
}

/** Every sealed product, priced or not. Empty when the file isn't published. */
const sealedItems = () => sealedDoc().then((d) => [...d.items, ...(d.unpriced ?? [])]).catch(() => [] as SealedItem[]);

let catalogMap: Promise<{ idx: Index; byId: Map<string, IndexRow>; ja: Index }> | null = null;
/** English and Japanese cards together: for search, card pages and valuing a collection. */
function catalog() {
  if (!catalogMap) {
    catalogMap = Promise.all([index(), japan(), sealedItems()]).then(([en, ja, boxes]) => {
      const byId = new Map(en.byId);
      for (const r of ja.cards) byId.set(`tcg:${r[0]}`, r);
      // Sealed products can be owned and watched like cards. They're only looked up by id, never searched.
      for (const [id, name, type, setId, market, , image, change7d] of boxes) {
        const key = `tcg:${id}`;
        if (!byId.has(key)) byId.set(key, [Number(id), name, setId, null, null, null, [['sealed', market, null, null, change7d ?? null]], { type, image }]);
      }
      return { idx: { ...en.idx, sets: { ...en.idx.sets, ...ja.sets } }, byId, ja };
    });
  }
  return catalogMap;
}

/** The printing a card defaults to: the regular one, never 1st Edition unless it's the only one. */
const regular = (r: IndexRow) => r[6].find((x) => !/^1stEdition/i.test(x[0])) ?? r[6][0];

function cardFromRow(r: IndexRow, idx: Index, variant?: string): Card {
  const set = idx.sets[r[2]];
  const v = (variant && r[6].find((x) => x[0] === variant)) || regular(r);
  return {
    id: `tcg:${r[0]}`, game: 'pokemon', name: r[1], set: set?.[0] ?? null, setCode: set?.[1] ?? null, number: r[3], total: r[4], rarity: r[5],
    year: set?.[3] ? Number(set[3].slice(0, 4)) : null, image: `${idx.imageBase}${r[0]}_200w.jpg`, imageLarge: `${idx.imageBase}${r[0]}_400w.jpg`,
    variant: v?.[0], price: v?.[1] ?? null, change7d: v?.[4] ?? null, grades: v && (v[2] || v[3]) ? { g9: v[2] ?? undefined, psa10: v[3] ?? undefined } : null,
    ...({ series: set?.[2], setId: r[2] } as object),
    ...(r[7] ? { sealed: r[7].type, image: r[7].image, imageLarge: r[7].image } : {}),
  };
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const stripZeros = (n: string) => n.toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');

/** Japanese cards come after English ones, unless the search says "jp" or "japanese" (then only them). */
async function search(q: string, limit = 24) {
  const { idx, ja } = await catalog();
  const num = /([A-Za-z]*\d+[a-z]?)\s*\/\s*([A-Za-z]*\d+)/.exec(q);
  let words = norm(q.replace(/[A-Za-z]*\d+[a-z]?\s*\/\s*[A-Za-z]*\d+/, ' ')).split(' ').filter(Boolean);
  const onlyJapanese = words.some((w) => w === 'jp' || w === 'japanese' || w === 'jpn');
  words = words.filter((w) => w !== 'jp' && w !== 'japanese' && w !== 'jpn');
  // "jumbo" is a filter, not a name word: only oversized cards (docs/design/jumbo.md).
  const onlyJumbo = words.includes('jumbo');
  words = words.filter((w) => w !== 'jumbo');
  const jumboRow = (r: IndexRow) => isJumbo(idx.sets[r[2]]?.[0]);
  const english = (await index()).idx.cards;
  const japaneseIds = new Set(ja.cards.map((r) => r[0]));
  const rows = onlyJapanese ? ja.cards : [...english, ...ja.cards];
  const out: { r: IndexRow; s: number }[] = [];
  for (const r of rows) {
    if (onlyJumbo && !jumboRow(r)) continue;
    if (num && stripZeros(r[3] ?? '') !== stripZeros(num[1])) continue;
    const name = norm(r[1]);
    const set = norm(idx.sets[r[2]]?.[0] ?? '');
    let s = 0;
    let ok = true;
    for (const w of words) {
      if (name.split(' ').some((t) => t.startsWith(w))) s += 2;
      else if (set.includes(w)) s += 1;
      // A card number, plain or with letters ("25", "xy121", "swsh020").
      else if (/^[a-z]*\d+[a-z]?$/.test(w) && stripZeros(r[3] ?? '') === stripZeros(w)) s += 1.5;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (name === words.join(' ')) s += 3;
    // "001/165": the set size picks the set, so those cards come first.
    if (num && r[4] && stripZeros(r[4]) === stripZeros(num[2])) s += 3;
    s += Math.min(1.5, Math.log10((r[6][0]?.[1] ?? 0) + 1) / 2);
    if (!onlyJapanese && japaneseIds.has(r[0])) s -= 2.5;
    out.push({ r, s });
  }
  // "jumbo" alone: the Jumbo set, newest first (higher product ids are newer).
  if (onlyJumbo && !words.length && !num) out.sort((a, b) => b.r[0] - a.r[0]);
  else out.sort((a, b) => b.s - a.s);
  // Sealed products come after the cards, with a few places kept for them.
  const boxes = onlyJapanese || onlyJumbo || num ? [] : searchSealed(await sealedItems(), words, idx.sets).slice(0, 40);
  const cards = pairJumbos(out.map((x) => x.r), jumboRow).slice(0, limit - Math.min(4, boxes.length)).map((r) => cardFromRow(r, idx));
  if (!boxes.length) return cards;
  const { byId } = await catalog();
  return [...cards, ...boxes.slice(0, limit - cards.length).map((b) => cardFromRow(byId.get(`tcg:${b[0]}`)!, idx))];
}

/** The same card in the other size (regular <-> Jumbo), newest if there are several; null when there's none. */
async function otherSize(id: string) {
  const { idx, byId } = await index();
  const r = byId.get(id);
  if (!r) return { other: null };
  const jumbo = isJumbo(idx.sets[r[2]]?.[0]);
  const k = sizeKey(r);
  let best: IndexRow | null = null;
  for (const x of idx.cards) {
    if (x === r || isJumbo(idx.sets[x[2]]?.[0]) === jumbo || sizeKey(x) !== k) continue;
    if (!best || x[0] > best[0]) best = x;
  }
  return { other: best ? cardFromRow(best, idx) : null };
}

/** A Jumbo card goes straight after the regular card with the same name and number, never before it. */
/** Same card in another size: base name (no " - XY17", no "(...)") and number. */
const sizeKey = (r: IndexRow) => `${norm(r[1].replace(/\s+-\s+.*$/, '').replace(/\([^)]*\)/g, ''))}|${stripZeros(r[3] ?? '')}`;

function pairJumbos<R extends IndexRow>(rows: R[], jumbo: (r: R) => boolean): R[] {
  const key = sizeKey;
  const paired = new Set(rows.filter((r) => !jumbo(r)).map(key));
  const after = new Map<string, R[]>();
  for (const r of rows) if (jumbo(r) && paired.has(key(r))) after.set(key(r), [...(after.get(key(r)) ?? []), r]);
  const out: R[] = [];
  for (const r of rows) {
    if (jumbo(r) && paired.has(key(r))) continue;
    out.push(r);
    if (!jumbo(r) && after.has(key(r))) { out.push(...after.get(key(r))!); after.delete(key(r)); }
  }
  return out;
}

// ---------------------------------------------------------------- collection
type LocalHolding = Omit<Holding, 'value' | 'basis' | 'total' | 'change7d' | 'variantResolved' | 'imageUrl' | 'sealedType'> & { deleted?: boolean };
/** Everything stored, including deletions kept for sync. */
const allHoldings = () => LS.get<LocalHolding[]>('holdings', []);
const holdings = () => allHoldings().filter((h) => !h.deleted);
const saveHoldings = (h: LocalHolding[], changed: string[]) => { LS.set('holdings', h); markDirty(changed); };
/** One raw copy: the nearest published price for its condition, else the Near Mint price. */
const rawPrice = (v: IndexVariant, condition: string | null | undefined) => conditionPrice(condition, v[5]).price ?? v[1];

async function valued(): Promise<Holding[]> {
  const list = holdings();
  if (!list.length) return [];
  const { byId, idx } = await catalog();
  return list.map((h) => {
    const r = byId.get(h.cardId);
    const v = r ? (r[6].find((x) => x[0] === h.variant) ?? regular(r)) : null;
    let value: number | null = null;
    let basis = 'raw';
    if (v) {
      const g = Number(h.grade);
      if (h.grader && g >= 10 && v[3]) { value = v[3]; basis = 'psa10'; }
      else if (h.grader && g >= 9 && g < 10 && v[2]) { value = v[2]; basis = 'g9'; }
      else {
        // The basis names the condition the published price belongs to, which is not always the
        // one asked for: with no Heavily Played price we use the nearest the source does publish.
        const near = h.grader ? { price: null, from: null } : conditionPrice(h.condition, v[5]);
        value = h.grader ? v[1] : near.price ?? v[1];
        if (near.from) basis = near.from;
      }
    }
    const card = r ? cardFromRow(r, idx, h.variant ?? undefined) : null;
    // Your own value wins; a Chinese card has no market price.
    if (h.customValue != null) { value = h.customValue; basis = 'yours'; }
    else if (h.language === 'zh') { value = null; basis = 'none'; }
    return {
      ...h, imageUrl: card?.image ?? h.image, value, basis, total: value != null ? Math.round(value * h.quantity * 100) / 100 : null,
      change7d: v?.[4] ?? null, variantResolved: v?.[0] ?? h.variant,
      sealedType: h.variant === 'sealed' ? r?.[7]?.type ?? 'Sealed' : null,
    } as Holding;
  });
}

/** Which binder a card counts in: its own when that binder still exists, else Main. */
function binderOfLocal(h: { binderId?: string | null }) {
  const own = LS.get<Record<string, any>>('settings', {}).binders;
  return h.binderId && Array.isArray(own) && own.some((b: any) => b?.id === h.binderId) ? h.binderId : 'main';
}

async function collection(days: number, binder = 'all') {
  const all = await valued();
  // Only the catalogue knows whether this week's change is really "since the price source
  // changed" — and it is four megabytes. `valued()` already loads it when there are cards to
  // price; with none there is nothing to label, so nothing worth downloading it for. That is the
  // whole of a signed-out visit to the front page.
  const idxSince = all.length ? (await index()).idx.changeSince ?? null : null;
  // One binder's cards (Main = no binder or an unknown one); totals below are for what's shown.
  const items = binder === 'all' ? all : all.filter((h) => binderOfLocal(h) === binder);
  const value = items.reduce((s, h) => s + (h.total ?? 0), 0);
  const withCost = items.filter((h) => h.costBasis != null);
  const cost = withCost.reduce((s, h) => s + (h.costBasis ?? 0) * h.quantity, 0);
  const costedValue = withCost.reduce((s, h) => s + (h.total ?? 0), 0);
  const change7 = items.reduce((s, h) => (h.total != null && h.change7d != null ? s + (h.total - h.total / (1 + h.change7d)) : s), 0);
  const byGame = { pokemon: Math.round(value * 100) / 100 };
  // Daily snapshots of this browser's collection, kept locally.
  const today = new Date().toISOString().slice(0, 10);
  const snaps = LS.get<[string, number][]>('snapshots', []).filter((s) => s[0] !== today);
  // The daily snapshots are for the whole collection, so only the All view records them.
  if (binder === 'all') {
    if (items.length) snaps.push([today, Math.round(value * 100) / 100]);
    LS.set('snapshots', snaps.slice(-730));
  }
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  return {
    items,
    summary: {
      value, cost: cost || null, gain: cost ? costedValue - cost : null, gainPct: cost ? (costedValue - cost) / cost : null,
      change7d: change7, change7dPct: value ? change7 / (value - change7) : null, change7dSince: idxSince,
      count: items.reduce((s, h) => s + h.quantity, 0), unique: items.length, byGame, movers: [],
      // Snapshots are of the whole collection: a binder view has no history of its own yet.
      history: binder === 'all' ? snaps.filter((s) => s[0] >= since) : [],
    },
  };
}

// ---------------------------------------------------------------- deals & spreads
const RARITY: Record<string, (r: string) => boolean> = {
  sir: (r) => /^Special Illustration/i.test(r),
  ir: (r) => r === 'Illustration Rare',
  hyper: (r) => /Hyper|Secret|Rainbow/i.test(r),
  ultra: (r) => /Ultra|Double Rare|ACE SPEC|Amazing|Radiant|Prism|BREAK|LV\.X/i.test(r),
  holo: (r) => /Holo|Shiny|Shining|Star/i.test(r),
};
function cardMatches(c: Card & { series?: string; setId?: string }, q: Record<string, string>) {
  if (q.series && c.series !== q.series) return false;
  if (q.rarity && RARITY[q.rarity] && !RARITY[q.rarity](c.rarity ?? '')) return false;
  if (q.set && c.setId !== q.set) return false;
  return true;
}
const page = <T,>(items: T[], q: Record<string, string>) => {
  const off = Number(q.offset) || 0;
  const lim = Math.min(200, Number(q.limit) || 50);
  return { items: items.slice(off, off + lim), total: items.length };
};

async function deals(q: Record<string, string>) {
  const all: Deal[] = (await file<{ items: Deal[] }>('deals.json')).items;
  let xs = all.filter((d) => cardMatches(d.card as any, q));
  if (q.max) xs = xs.filter((d) => d.price <= Number(q.max));
  if (q.min) xs = xs.filter((d) => d.price >= Number(q.min));
  const counts: Record<string, number> = {};
  for (const d of xs) counts[d.kind] = (counts[d.kind] ?? 0) + 1;
  if (q.kind) xs = xs.filter((d) => d.kind === q.kind);
  const sorters: Record<string, (a: Deal, b: Deal) => number> = {
    upside: (a, b) => b.upside - a.upside, discount: (a, b) => a.price / a.value - b.price / b.value, price: (a, b) => a.price - b.price, score: (a, b) => b.score - a.score,
  };
  xs = [...xs].sort(sorters[q.sort] ?? sorters.score);
  return { ...page(xs, q), counts };
}

async function spreads(q: Record<string, string>) {
  const c = costs();
  const all: Spread[] = (await file<{ items: Spread[] }>('spreads.json')).items.map((s) => {
    const g = gradeEV(s.raw, { ...(s.card.grades ?? {}), g9: s.g9 ?? undefined, psa10: s.psa10 }, c, s.rates);
    return g ? { ...s, cost: g.cost, ev: g.ev, profit: g.profit, roi: g.roi, breakEven: g.breakEven, outcomes: g.outcomes, if10: g.if10 } : s;
  });
  let xs = all.filter((s) => cardMatches(s.card as any, q));
  if (q.maxRaw) xs = xs.filter((s) => s.raw <= Number(q.maxRaw));
  if (q.minRaw) xs = xs.filter((s) => s.raw >= Number(q.minRaw));
  if (q.minProfit != null && q.minProfit !== '') xs = xs.filter((s) => s.profit >= Number(q.minProfit));
  if (q.minVolume) xs = xs.filter((s) => (s.volume ?? 0) >= Number(q.minVolume));
  const sorters: Record<string, (a: Spread, b: Spread) => number> = {
    roi: (a, b) => b.roi - a.roi, multiple: (a, b) => b.multiple - a.multiple, raw: (a, b) => a.raw - b.raw,
    breakEven: (a, b) => (a.breakEven ?? 9) - (b.breakEven ?? 9), profit: (a, b) => b.profit - a.profit,
  };
  xs.sort(sorters[q.sort] ?? sorters.profit);
  return page(xs, q);
}

// ---------------------------------------------------------------- card detail
const shardOf = (id: string) => Number(id.replace(/^\D+/, '')) % 128;

async function cardDetail(id: string) {
  let d: any = null;
  try { d = (await file<{ cards: Record<string, any> }>(`cards/${shardOf(id)}.json`)).cards[id] ?? null; } catch {}
  if (!d) {
    // Cheap cards have no detail file; build a minimal one from the index.
    const { byId, idx, ja } = await catalog();
    const r = byId.get(id);
    if (!r) throw Object.assign(new Error('not found'), { status: 404 });
    const japanese = Boolean(ja.sets[r[2]]);
    const card = cardFromRow(r, idx);
    d = {
      card, ext: {}, set: { id: r[2], name: idx.sets[r[2]]?.[0], series: idx.sets[r[2]]?.[2] },
      variants: r[6].map((v) => ({ variant: v[0], label: v[0], price: v[1], priceLow: null, confidence: null, change7d: v[4], change7dSince: idx.changeSince ?? null, change30d: null, grades: v[2] || v[3] ? { g9: v[2], psa10: v[3] } : null, cond: v[5] ?? null, volume: null, sources: [], grading: null })),
      history: {}, rates: { era: 'modern', custom: false, p10: 0.45, p9: 0.42, p8: 0.1 }, signals: [], listings: [],
      sealed: Boolean(r[7]),
      links: { tcgplayer: `https://www.tcgplayer.com/product/${r[0]}`, ebaySold: `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(`${r[1]} ${r[3] ?? ''}${japanese ? ' japanese' : ''}`)}&LH_Sold=1&LH_Complete=1` },
    };
  }
  const rates = LS.get<Record<string, any>>('gemRates', {})[id];
  if (rates) d = { ...d, rates: { ...d.rates, ...rates, custom: true } };
  const all = await valued();
  return { ...d, costs: costs(), holdings: all.filter((h) => h.cardId === id), watch: LS.get<any[]>('watchlist', []).filter((w) => w.cardId === id) };
}

// ---------------------------------------------------------------- router
export async function staticRequest(method: string, url: string, body?: any): Promise<any> {
  const u = new URL(url, location.origin);
  const path = u.pathname.replace(/^.*?\/api\//, '/api/');
  const q = Object.fromEntries(u.searchParams);
  const m = (re: RegExp) => re.exec(path);
  let r: RegExpExecArray | null;

  if (method === 'GET') {
    if (path === '/api/status') {
      const s = await file('status.json');
      return { ...s, counts: { ...s.counts, holdings: holdings().length } };
    }
    if (path === '/api/market') return file('market.json');
    if (path === '/api/deals') return deals(q);
    if (path === '/api/spreads') return spreads(q);
    if (path === '/api/search') return { items: await search(q.q ?? '', Number(q.limit) || 24) };
    if (path === '/api/sets') return file('sets.json');
    if (path === '/api/index') return (await index()).idx;
    if ((r = m(/^\/api\/sets\/([^/]+)$/))) return file(`sets/${decodeURIComponent(r[1])}.json`);
    if ((r = m(/^\/api\/cards\/([^/]+)\/size$/))) return otherSize(decodeURIComponent(r[1]));
    if ((r = m(/^\/api\/cards\/([^/]+)$/))) return cardDetail(decodeURIComponent(r[1]));
    if (path === '/api/settings') return { ...localSettings(), static: true };
    if (path === '/api/collection') return collection(Number(q.days) || 90, q.binder || 'all');
    if (path === '/api/watchlist') {
      // Nothing watched, nothing to price: the catalogue is megabytes and this page is often empty.
      const watching = LS.get<any[]>('watchlist', []);
      if (!watching.length) return { items: [] };
      const { byId, idx } = await catalog();
      return {
        items: watching.flatMap((w) => {
          const row = byId.get(w.cardId);
          if (!row) return [];
          const card = cardFromRow(row, idx, w.variant);
          return [{ card, variant: w.variant ?? card.variant, variantLabel: '', target: w.target, bestAsk: null, hit: w.target != null && card.price != null && card.price <= w.target, alert: Boolean(w.alert && w.target != null), createdAt: w.createdAt }];
        }),
      };
    }
  }

  // Card facts for a list of ids (someone else's wishlist).
  if (path === '/api/lookup' && method === 'POST') {
    if (!(body.items ?? []).length) return { items: [] };
    const { byId, idx } = await catalog();
    return { items: (body.items ?? []).map((it: { cardId: string; variant?: string | null }) => { const r = byId.get(it.cardId); return r ? cardFromRow(r, idx, it.variant ?? undefined) : null; }) };
  }

  // Market values for a list of cards (trading shows what each side is worth).
  if (path === '/api/prices' && method === 'POST') {
    const { byId } = await catalog();
    return {
      values: (body.items ?? []).map((it: { cardId: string; variant?: string | null; grader?: string | null; grade?: string | null; condition?: string | null; language?: string | null }) => {
        const r = byId.get(it.cardId);
        if (!r || it.language === 'zh') return null;
        const v = r[6].find((x) => x[0] === it.variant) ?? regular(r);
        if (!v) return null;
        const g = Number(it.grade);
        if (it.grader && g >= 10 && v[3]) return v[3];
        if (it.grader && g >= 9 && g < 10 && v[2]) return v[2];
        return it.grader ? v[1] : rawPrice(v, it.condition);
      }),
    };
  }
  if (path === '/api/settings' && method === 'PUT') {
    LS.set('settings', { ...LS.get('settings', {}), ...body });
    markDataChanged();
    return { ...localSettings(), static: true };
  }
  if (path === '/api/refresh') return { started: false, running: 'GitHub Actions (every 6 hours)' };

  // CSV import (docs/design/csv.md): match the file's rows, then add the chosen ones as one History add.
  if (path === '/api/import/match' && method === 'POST') {
    const ix = await importIndexes();
    const { byId, idx } = await catalog();
    return { items: (body.rows as FileRow[]).map((row) => {
      const mt = matchRow(row, ix.en, ix.ja, ix.sealed);
      const r = mt.cardId ? byId.get(mt.cardId) : null;
      return { ...mt, card: r ? cardFromRow(r, idx, mt.variant ?? undefined) : null };
    }) };
  }
  if (path === '/api/import/add' && method === 'POST') {
    const { byId, idx } = await catalog();
    const now = Date.now(); // one moment for all, so History shows one add with Remove all
    const added: LocalHolding[] = [];
    for (let it of body.items as any[]) {
      const row = byId.get(it.cardId);
      if (!row) continue; // only cards in our catalog reach the collection
      const card = cardFromRow(row, idx, it.variant ?? undefined);
      if (row[7]) it = { ...it, variant: 'sealed', condition: 'NM', grader: null, grade: null, language: null };
      added.push({
        id: crypto.randomUUID(), cardId: it.cardId, game: 'pokemon', name: card.name, setName: card.set ?? null, number: card.number ?? null,
        image: card.image ?? null, variant: it.variant ?? card.variant ?? null, grader: it.grader ?? null, grade: it.grade ?? null,
        condition: it.condition ?? 'NM', quantity: Math.min(999, Math.max(1, Number(it.quantity) || 1)), costBasis: it.costBasis ?? null,
        acquiredAt: it.acquiredAt ?? null, notes: it.notes ?? null, createdAt: now, updatedAt: now, language: it.language ?? null, customValue: it.customValue ?? null,
        // Set only by a restore: the binder the card was filed in when the backup was written.
        binderId: it.binderId ?? null,
      });
    }
    saveHoldings([...added, ...allHoldings()], added.map((h) => h.id));
    return { added: added.reduce((n, h) => n + h.quantity, 0) };
  }
  // Move cards to a binder (null/'main' = Main): the ones listed in ids, or every card in binder `from`
  // (used when a binder is deleted).
  if (path === '/api/collection/move' && method === 'POST') {
    const to = body.to && body.to !== 'main' ? String(body.to) : null;
    const ids: Set<string> | null = Array.isArray(body.ids) ? new Set(body.ids.map(String)) : null;
    const now = Date.now();
    const moved: string[] = [];
    const list = allHoldings().map((h) => {
      if (h.deleted || (ids ? !ids.has(h.id) : (h.binderId ?? null) !== body.from)) return h;
      moved.push(h.id);
      return { ...h, binderId: to, updatedAt: now };
    });
    saveHoldings(list, moved);
    return { moved: list.filter((h) => moved.includes(h.id)).reduce((n, h) => n + h.quantity, 0) };
  }
  if (path === '/api/collection' && method === 'POST') {
    const { byId, idx } = await catalog();
    const row = byId.get(body.cardId);
    const card = row ? cardFromRow(row, idx, body.variant) : null;
    const now = Date.now();
    const h: LocalHolding = {
      id: crypto.randomUUID(), cardId: body.cardId, game: 'pokemon', name: card?.name ?? 'Card', setName: card?.set ?? null, number: card?.number ?? null,
      image: card?.image ?? null, variant: body.variant ?? card?.variant ?? null, grader: body.grader ?? null, grade: body.grade ?? null,
      condition: body.condition ?? 'NM', quantity: Math.max(1, Number(body.quantity) || 1), costBasis: body.costBasis ?? null,
      acquiredAt: body.acquiredAt ?? null, notes: body.notes ?? null, createdAt: now, updatedAt: now,
      language: body.language ?? null, customValue: body.customValue ?? null,
      binderId: body.binderId && body.binderId !== 'main' ? String(body.binderId) : null,
    };
    saveHoldings([h, ...allHoldings()], [h.id]);
    return (await valued()).find((x) => x.id === h.id);
  }
  if ((r = m(/^\/api\/collection\/([^/]+)$/))) {
    const id = decodeURIComponent(r[1]);
    if (method === 'PATCH') {
      saveHoldings(allHoldings().map((h) => (h.id === id ? { ...h, ...body, id, updatedAt: Date.now() } : h)), [id]);
      return (await valued()).find((x) => x.id === id);
    }
    if (method === 'DELETE') {
      // Kept as a deletion so it also disappears from the phone.
      saveHoldings(allHoldings().map((h) => (h.id === id ? { ...h, deleted: true, updatedAt: Date.now() } : h)), [id]);
      return { ok: true };
    }
  }
  if (path === '/api/watchlist' && method === 'PUT') {
    const list = LS.get<any[]>('watchlist', []).filter((w) => !(w.cardId === body.cardId && (w.variant ?? null) === (body.variant ?? null)));
    const prev = LS.get<any[]>('watchlist', []).find((w) => w.cardId === body.cardId && (w.variant ?? null) === (body.variant ?? null));
    // A box added from search has no printing yet: it's 'sealed', which is what alerts are keyed on.
    if (body.variant == null && (await catalog()).byId.get(body.cardId)?.[7]) body = { ...body, variant: 'sealed' };
    const target = body.target != null && body.target !== '' ? Number(body.target) : null;
    // alert: tell me when it's at or under the target (only with a target; docs/design/wishlist.md).
    list.unshift({ cardId: body.cardId, variant: body.variant ?? null, target, alert: target != null && Boolean(body.alert), createdAt: prev?.createdAt ?? Date.now() });
    LS.set('watchlist', list);
    markDataChanged();
    return { ok: true };
  }
  if ((r = m(/^\/api\/watchlist\/([^/]+)$/)) && method === 'DELETE') {
    const id = decodeURIComponent(r[1]);
    LS.set('watchlist', LS.get<any[]>('watchlist', []).filter((w) => !(w.cardId === id && (!q.variant || w.variant === q.variant || w.variant == null))));
    markDataChanged();
    return { ok: true };
  }
  if ((r = m(/^\/api\/cards\/([^/]+)\/gem-rates$/))) {
    const id = decodeURIComponent(r[1]);
    const all = LS.get<Record<string, any>>('gemRates', {});
    if (method === 'PUT') all[id] = { p10: Number(body.p10), p9: Number(body.p9), p8: Number(body.p8) };
    else delete all[id];
    LS.set('gemRates', all);
    return cardDetail(id);
  }
  throw Object.assign(new Error('Not available on the hosted site'), { status: 404 });
}
