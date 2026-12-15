// CSV import and export (docs/design/csv.md): the "Comps CSV" format, safe cells, and the
// building blocks the importer uses to read other apps' files. Nothing here touches the network.
import type { Holding } from './types';

// ---------------------------------------------------------------- writing

/** Cells starting with these could run as a formula in Excel or Google Sheets. */
const RISKY = /^[=+\-@\t\r]/;

/** One CSV cell: formula-safe (leading ') and quoted per RFC 4180. Empty for null/undefined. */
export function csvCell(v: unknown): string {
  if (v == null) return '';
  let s = String(v);
  if (RISKY.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A whole CSV file: UTF-8 BOM (so Excel reads accents), header row, CRLF line ends. */
export function toCsv(header: readonly string[], rows: unknown[][]): string {
  return '﻿' + [header.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n') + '\r\n';
}

export const COMPS_HEADER = ['Name', 'Set', 'Number', 'Printing', 'Condition', 'Grader', 'Grade', 'Quantity', 'Paid each',
  'Date added', 'Language', 'My value', 'Notes', 'Market value each', 'Market value total', 'Comps ID'] as const;

/** Printing names as the website shows them (same as the server's VARIANT_LABEL). */
const PRINTING_LABEL: Record<string, string> = {
  normal: 'Normal', holofoil: 'Holo', reverseHolofoil: 'Reverse Holo', '1stEditionHolofoil': '1st Edition Holo',
  '1stEditionNormal': '1st Edition', unlimitedHolofoil: 'Unlimited Holo',
};

/** "reverseHolofoil" -> "Reverse Holo"; unknown keys are spelled out ("someNewFoil" -> "Some New Foil"). */
export function printingLabel(variant: string | null | undefined): string {
  if (!variant) return 'Standard';
  if (PRINTING_LABEL[variant]) return PRINTING_LABEL[variant];
  const words = variant.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' ');
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

// TCGplayer's printing names (as the server's variantKey reads them).
const TCG_PRINTING: Record<string, string> = {
  normal: 'normal', holofoil: 'holofoil', reverseholofoil: 'reverseHolofoil', '1steditionholofoil': '1stEditionHolofoil',
  '1steditionnormal': '1stEditionNormal', '1stedition': '1stEditionNormal', unlimitedholofoil: 'unlimitedHolofoil', unlimited: 'normal',
};

/** A printing name from a file (ours, TCGplayer's or a key) back to our key: "Reverse Holo" / "Reverse Holofoil" -> "reverseHolofoil". */
export function printingKey(label: string): string {
  const k = label.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const [key, l] of Object.entries(PRINTING_LABEL)) if (l.toLowerCase().replace(/[^a-z0-9]/g, '') === k || key.toLowerCase() === k) return key;
  if (TCG_PRINTING[k]) return TCG_PRINTING[k];
  const words = label.split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('') || 'normal';
}

const plainMoney = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? '' : String(Math.round(n * 100) / 100));
const isoDay = (v: string | number | null | undefined) => {
  if (v == null || v === '') return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

/** The collection as a Comps CSV file (one row per holding line). `totals` gives each card's set size, so Number reads as printed (125/197). */
export function compsCsv(items: Holding[], totals: Map<string, string | null> = new Map()): string {
  const rows = items.map((h) => [
    h.name, h.setName ?? '', h.number ? (totals.get(h.cardId) ? `${h.number}/${totals.get(h.cardId)}` : h.number) : '', printingLabel(h.variantResolved ?? h.variant), h.grader ? 'NM' : (h.condition || 'NM').toUpperCase(),
    h.grader ?? '', h.grade ?? '', h.quantity, plainMoney(h.costBasis), isoDay(h.acquiredAt ?? h.createdAt),
    h.language === 'zh' ? 'Chinese' : 'English', plainMoney(h.customValue), h.notes ?? '',
    plainMoney(h.value), plainMoney(h.total), h.cardId,
  ]);
  return toCsv(COMPS_HEADER, rows);
}

// ---------------------------------------------------------------- reading

/** Parses CSV text (RFC 4180: quoted cells, doubled quotes, newlines inside quotes; BOM and CRLF ok). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/** Undoes csvCell's formula guard: one leading ' before = + - @ tab or CR. */
export const unguard = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

/** Header names compared case-insensitively, ignoring spaces and punctuation. */
export const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

export type CsvFormat = 'comps' | 'tcgplayer' | 'collectr' | 'generic' | null;

/** Which app made the file, from its header row (column order and extra columns don't matter). */
export function detectFormat(header: string[]): CsvFormat {
  const has = new Set(header.map(headerKey));
  const any = (...ks: string[]) => ks.some((k) => has.has(k));
  if (has.has('compsid') || (has.has('name') && has.has('set') && has.has('number') && has.has('printing'))) return 'comps';
  if (any('productid', 'tcgplayerid') || (any('productname', 'simplename') && any('setname', 'set') && any('number', 'cardnumber') && !has.has('cardcondition'))) return 'tcgplayer';
  if (has.has('portfolioname') || (has.has('productname') && has.has('cardnumber') && has.has('cardcondition'))) return 'collectr';
  if (any('name', 'card', 'cardname', 'productname')) return 'generic';
  return null;
}

const CONDITIONS: [RegExp, string][] = [
  [/^(near ?mint|nm|mint|nm-?m)$/, 'NM'],
  [/^(lightly ?played|lp|excellent)$/, 'LP'],
  [/^(moderately ?played|mp|good)$/, 'MP'],
  [/^(heavily ?played|hp|played)$/, 'HP'],
  [/^(damaged|dmg|poor)$/, 'DMG'],
];

/** A condition name to ours; `read: false` when it was blank or unknown (then NM, and the row is flagged). */
export function readCondition(v: string | null | undefined): { condition: string; read: boolean } {
  const s = String(v ?? '').trim().toLowerCase();
  for (const [re, c] of CONDITIONS) if (re.test(s)) return { condition: c, read: true };
  return { condition: 'NM', read: false };
}

/** "PSA 10", "BGS 9.5", "CGC 9" -> grader and grade; "Ungraded", "Raw" or blank -> raw (nulls). */
export function readGrade(v: string | null | undefined): { grader: string | null; grade: string | null } {
  const m = /^\s*(PSA|BGS|CGC|SGC|TAG|ACE)\s*([0-9]+(?:\.[05])?)\s*$/i.exec(String(v ?? ''));
  return m ? { grader: m[1].toUpperCase(), grade: m[2] } : { grader: null, grade: null };
}

/** "$1,234.50" -> 1234.5; anything that isn't a number -> null (never 0). */
export function readMoney(v: string | null | undefined): number | null {
  const s = String(v ?? '').replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 100) / 100;
}

/** Whole numbers 1-999; otherwise null (the row is skipped: "Quantity not read"). */
export function readQuantity(v: string | null | undefined): number | null {
  const s = String(v ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 999 ? n : null;
}
