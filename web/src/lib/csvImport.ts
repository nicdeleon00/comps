// Reading a CSV from Comps, TCGplayer, Collectr or anything with card names, and matching each row
// to a card in our catalog (docs/design/csv.md). Pure functions: no network, nothing stored here.
import { parseCsv, unguard, headerKey, detectFormat, readCondition, readGrade, readMoney, readQuantity, printingKey, type CsvFormat } from './csv.ts';

export const IMPORT_LIMITS = { bytes: 5 * 1024 * 1024, rows: 10_000 };

export const IMPORT_ERRORS = {
  unreadable: "We couldn't read this file. Save it as CSV (comma-separated) and try again.",
  tooBig: 'This file is too big. Split it into files under 5 MB and 10,000 rows.',
  empty: 'No cards found in this file.',
  noName: "We couldn't find card names in this file. It needs a column called Name or Card Name.",
  notBackup: "This JSON isn't a Comps backup. Use the file called comps-backup-….json, or a CSV.",
} as const;

/** One row as read from the file (prices from other apps are never read). */
export type FileRow = {
  line: string;
  name: string; set: string; number: string; printing: string;
  condition: string; conditionRead: boolean; grader: string | null; grade: string | null;
  quantity: number | null; paid: number | null; date: string | null; language: 'en' | 'ja' | 'zh' | null;
  myValue: number | null; notes: string | null; id: string | null;
  /** Only set when restoring a backup (lib/restore.ts); a CSV has no binder column. */
  binderId?: string | null;
};

// Column names we read, per field, as headerKey()s. Order matters: the first one present wins.
const COLUMNS: Record<string, string[]> = {
  name: ['name', 'productname', 'simplename', 'cardname', 'card'],
  set: ['set', 'setname'],
  number: ['number', 'cardnumber'],
  printing: ['printing', 'variance'],
  condition: ['condition', 'cardcondition'],
  grader: ['grader'],
  grade: ['grade'],
  quantity: ['quantity', 'totalquantity', 'qty'],
  paid: ['paideach', 'averagecostpaid'],
  date: ['dateadded'],
  language: ['language'],
  myValue: ['myvalue', 'priceoverride'],
  notes: ['notes'],
  compsId: ['compsid'],
  tcgId: ['productid', 'tcgplayerid'],
};

const LANGUAGES: Record<string, 'en' | 'ja' | 'zh'> = { english: 'en', en: 'en', japanese: 'ja', ja: 'ja', jp: 'ja', chinese: 'zh', zh: 'zh' };

/** Reads the file: its format and rows, or one of IMPORT_ERRORS. */
export function readImport(text: string): { format: CsvFormat; rows: FileRow[] } | { error: string } {
  if (text.length > IMPORT_LIMITS.bytes) return { error: IMPORT_ERRORS.tooBig };
  if (/\u0000/.test(text)) return { error: IMPORT_ERRORS.unreadable };
  const all = parseCsv(text);
  if (!all.length) return { error: IMPORT_ERRORS.unreadable };
  const [header, ...body] = all;
  const format = detectFormat(header);
  if (!format) return { error: header.length > 1 ? IMPORT_ERRORS.noName : IMPORT_ERRORS.unreadable };
  if (body.length > IMPORT_LIMITS.rows) return { error: IMPORT_ERRORS.tooBig };
  if (!body.length) return { error: IMPORT_ERRORS.empty };
  const keys = header.map(headerKey);
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([f, names]) => [f, names.map((n) => keys.indexOf(n)).find((i) => i >= 0) ?? -1]));
  const get = (r: string[], f: string) => (col[f] >= 0 ? unguard((r[col[f]] ?? '').trim()) : '');
  const rows = body.map((r): FileRow => {
    const cond = readCondition(get(r, 'condition'));
    // Collectr puts "PSA 10" in Grade; Comps has Grader and Grade apart.
    const g = get(r, 'grader') ? { grader: get(r, 'grader').toUpperCase(), grade: get(r, 'grade') || null } : readGrade(get(r, 'grade'));
    const id = get(r, 'compsId') || (get(r, 'tcgId') ? `tcg:${get(r, 'tcgId')}` : '');
    const lang = get(r, 'language').toLowerCase();
    return {
      line: r.filter(Boolean).slice(0, 4).join(' · '),
      name: get(r, 'name'), set: get(r, 'set'), number: get(r, 'number'), printing: get(r, 'printing'),
      condition: g.grader ? 'NM' : cond.condition, conditionRead: Boolean(g.grader) || cond.read || col.condition < 0,
      grader: g.grader, grade: g.grader ? g.grade : null,
      quantity: col.quantity >= 0 ? readQuantity(get(r, 'quantity')) : 1,
      paid: readMoney(get(r, 'paid')), date: /^\d{4}-\d{2}-\d{2}/.test(get(r, 'date')) ? get(r, 'date').slice(0, 10) : null,
      language: lang ? LANGUAGES[lang] ?? null : 'en',
      myValue: readMoney(get(r, 'myValue')), notes: get(r, 'notes') || null, id: id || null,
    };
  }).filter((r) => r.name || r.id);
  if (!rows.length) return { error: IMPORT_ERRORS.empty };
  return { format, rows };
}

// ---------------------------------------------------------------- matching

/** Catalog rows as in index.json: [productId, name, setId, number, total, rarity, [[variant, ...], ...]]. */
export type CatalogRow = [number, string, string, string | null, string | null, string | null, [string, ...unknown[]][]];
export type Catalog = { cards: CatalogRow[]; sets: Record<string, [string, ...unknown[]]> };

export type Match = {
  row: FileRow;
  status: 'ready' | 'check' | 'missing';
  /** Why it needs a check, or why it wasn't found; also notes like "Condition not read, set to NM". */
  reasons: string[];
  cardId: string | null;
  variant: string | null;
};

const words = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** "125/197" -> "125"; "025" -> "25"; "SV049" -> "SV49". */
const num = (s: string | null | undefined) => String(s ?? '').split('/')[0].trim().toUpperCase().replace(/^([A-Z]*)0+(?=\d)/, '$1');
const nameFits = (file: string, card: string) => { const a = words(file); const b = words(card); return Boolean(a) && (a === b || b.startsWith(a) || a.startsWith(b)); };

/** Builds lookups once per catalog (tens of thousands of cards). */
export function indexCatalog(cat: Catalog) {
  const byId = new Map<string, CatalogRow>();
  const bySetNum = new Map<string, CatalogRow[]>();
  const byNameNum = new Map<string, CatalogRow[]>();
  const byName = new Map<string, CatalogRow[]>();
  const push = (m: Map<string, CatalogRow[]>, k: string, r: CatalogRow) => { const xs = m.get(k); if (xs) xs.push(r); else m.set(k, [r]); };
  for (const r of cat.cards) {
    byId.set(`tcg:${r[0]}`, r);
    const set = words(cat.sets[r[2]]?.[0] ?? '');
    const n = num(r[3]);
    const nm = words(r[1].replace(/\s+-\s+.*$/, ''));
    if (n) push(bySetNum, `${set}|${n}`, r);
    if (n) push(byNameNum, `${nm}|${n}`, r);
    push(byName, nm, r);
  }
  return { cat, byId, bySetNum, byNameNum, byName };
}
export type CatalogIndex = ReturnType<typeof indexCatalog>;

/** The card's printing for a file label, or its regular printing (flagged) when it doesn't have that one. */
function pickVariant(card: CatalogRow, label: string): { variant: string | null; flagged: boolean } {
  const have = card[6].map((v) => v[0]);
  const regular = have.find((v) => !/^1stEdition/i.test(v)) ?? have[0] ?? null;
  if (!label) return { variant: regular, flagged: false };
  const want = printingKey(label);
  return have.includes(want) ? { variant: want, flagged: false } : { variant: regular, flagged: true };
}

/** Sealed products for matching, as in sealed.json: [productId, name, type, setId, ...]. */
export function indexSealed(items: [number, string, string, string, ...unknown[]][], sets: Catalog['sets']) {
  const byId = new Map<string, { id: string; set: string }>();
  const byName = new Map<string, { id: string; set: string }[]>();
  for (const [id, name, , setId] of items) {
    const hit = { id: `tcg:${id}`, set: words(sets[setId]?.[0] ?? '') };
    byId.set(hit.id, hit);
    const k = words(name);
    const xs = byName.get(k);
    if (xs) xs.push(hit); else byName.set(k, [hit]);
  }
  return { byId, byName };
}
export type SealedIndex = ReturnType<typeof indexSealed>;

/** A sealed product: by product id, or (for a row with no card number) by its exact name. */
function matchSealed(row: FileRow, sealed: SealedIndex): Match | null {
  const byId = row.id ? sealed.byId.get(row.id) : undefined;
  const set = words(row.set);
  let hit = byId;
  if (!hit && !num(row.number)) {
    const hits = sealed.byName.get(words(row.name)) ?? [];
    hit = hits.find((h) => set && h.set === set) ?? (hits.length === 1 ? hits[0] : undefined);
  }
  if (!hit) return null;
  const sure = Boolean(byId) || !set || hit.set === set;
  return { row: { ...row, condition: 'NM', conditionRead: true, grader: null, grade: null }, status: sure ? 'ready' : 'check', reasons: sure ? [] : ['Matched by name only'], cardId: hit.id, variant: 'sealed' };
}

/** Matches one file row to a card: id, then set + number, name + number, name + set, then a unique name. */
export function matchRow(row: FileRow, en: CatalogIndex, ja?: CatalogIndex, sealed?: SealedIndex): Match {
  const reasons: string[] = [];
  const miss = (why: string): Match => ({ row, status: 'missing', reasons: [why], cardId: null, variant: null });
  if (row.language == null) return miss('Language not supported yet');
  if (row.quantity == null) return miss('Quantity not read');
  const ix = row.language === 'ja' ? ja : en;
  if (!ix) return miss('Language not supported yet');
  const box = sealed && row.language === 'en' ? matchSealed(row, sealed) : null;
  if (box) return box;

  let card: CatalogRow | undefined;
  let sure = false;
  // 1. Ids: only well-formed ones that are in our catalog. Made-up ids fall through to the next steps.
  if (row.id && /^tcg:[0-9]{1,12}$/.test(row.id)) { card = ix.byId.get(row.id); sure = Boolean(card); }
  const n = num(row.number);
  const set = words(row.set);
  const name = words(row.name);
  // 2. Set + number.
  if (!card && set && n) {
    const hits = ix.bySetNum.get(`${set}|${n}`) ?? [];
    card = hits.find((r) => nameFits(row.name, r[1])) ?? (hits.length === 1 ? hits[0] : undefined);
    sure = Boolean(card) && (!row.name || nameFits(row.name, card![1]));
    if (card && !sure) reasons.push("The name doesn't match the card at that number");
  }
  // 3. Name + number.
  if (!card && name && n) {
    const hits = ix.byNameNum.get(`${name}|${n}`) ?? [];
    if (hits.length) { card = hits.find((r) => set && words(ix.cat.sets[r[2]]?.[0] ?? '').includes(set)) ?? hits[0]; reasons.push('Matched by name and number'); }
  }
  // 4. Name + set.
  if (!card && name && set) {
    const hits = (ix.byName.get(name) ?? []).filter((r) => words(ix.cat.sets[r[2]]?.[0] ?? '') === set);
    if (hits.length === 1) { card = hits[0]; reasons.push('Matched by name and set'); }
  }
  // 5. Name alone, only when exactly one card has it.
  if (!card && name) {
    const hits = ix.byName.get(name) ?? [];
    if (hits.length === 1) { card = hits[0]; reasons.push('Matched by name only'); }
  }
  if (!card) return miss(n ? 'No card with that name and number' : 'No card with that name');

  const v = pickVariant(card, row.printing);
  if (v.flagged) reasons.push(`No ${row.printing} printing, used the regular one`);
  if (!row.conditionRead) reasons.push('Condition not read, set to NM');
  // Ids and set + number (with a fitting name) are Ready; anything looser needs a check. Printing and
  // condition notes are shown but don't stop a row.
  return { row, status: sure ? 'ready' : 'check', reasons, cardId: `tcg:${card[0]}`, variant: v.variant };
}
