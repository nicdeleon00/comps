import { useMemo, useRef, useState } from 'preact/hooks';
import { revealCards } from '../lib/celebrate';
import { post, invalidate, get } from '../lib/api';
import { cardLine } from '../lib/format';
import { readImport, IMPORT_ERRORS, type FileRow, type Match } from '../lib/csvImport';
import { readBackup, looksLikeBackup } from '../lib/restore';
import { put } from '../lib/api';
import type { Card, Holding } from '../lib/types';
import { Sheet, GradeBadge, toast } from './ui';
import { Thumb } from './Thumb';
import { IconX } from './icons';

type Item = Match & { card: Card | null };
type Filter = 'ready' | 'check' | 'missing';

const FORMAT_LABEL: Record<string, string> = { comps: 'Comps file', tcgplayer: 'TCGplayer file', collectr: 'Collectr file', generic: 'CSV file', backup: 'Comps backup' };
const cards = (n: number) => `${n.toLocaleString()} card${n === 1 ? '' : 's'}`;

/** Import cards from a CSV file (docs/design/csv.md). Only adds: never changes or removes a card you have. */
export function ImportSheet({ have, onClose }: { have: Holding[]; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [format, setFormat] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [filter, setFilter] = useState<Filter>('ready');
  const [skipHave, setSkipHave] = useState(true);
  const [busy, setBusy] = useState(false);
  // Set only when the chosen file is a backup: the binders to put back before its cards go in.
  const [binders, setBinders] = useState<{ binders: { id: string; name: string; createdAt: number; order: number }[]; mainBinderName: string | null } | null>(null);

  const owned = useMemo(() => new Set(have.map((h) => `${h.cardId}|${h.variantResolved ?? h.variant}|${h.condition}|${h.grader ?? ''}|${h.grade ?? ''}`)), [have]);
  const alreadyHave = (it: Item) => owned.has(`${it.cardId}|${it.variant}|${it.row.condition}|${it.row.grader ?? ''}|${it.row.grade ?? ''}`);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setItems(null);
    if (file.size > 5 * 1024 * 1024) { setError(IMPORT_ERRORS.tooBig); return; }
    let text = '';
    try { text = await file.text(); } catch { setError(IMPORT_ERRORS.unreadable); return; }
    // A backup is read as itself: its rows carry Comps IDs, which the matcher treats as exact, so
    // it joins the same review list as any other file rather than taking a separate path.
    const backup = looksLikeBackup(text) ? readBackup(text) : null;
    if (backup && 'error' in backup) { setError(backup.error); return; }
    if (!backup && text.trimStart().startsWith('{')) { setError(IMPORT_ERRORS.notBackup); return; }
    const read = backup ? { rows: backup.rows, format: 'backup' as const } : readImport(text);
    if ('error' in read) { setError(read.error); return; }
    setBinders(backup ? { binders: backup.binders, mainBinderName: backup.mainBinderName } : null);
    setReading(read.rows.length);
    try {
      const res = await post<{ items: Item[] }>('/api/import/match', { rows: read.rows as FileRow[] });
      setFormat(FORMAT_LABEL[read.format ?? 'generic']);
      setItems(res.items);
      setFilter(res.items.some((x) => x.status === 'ready') ? 'ready' : res.items.some((x) => x.status === 'check') ? 'check' : 'missing');
    } catch {
      setError(IMPORT_ERRORS.unreadable);
    } finally {
      setReading(null);
    }
  }

  const count = (f: Filter) => (items ?? []).filter((x) => x.status === f).length;
  const toAdd = (items ?? []).filter((x) => x.status === 'ready' && !(skipHave && alreadyHave(x)));
  const addCount = toAdd.reduce((n, x) => n + (x.row.quantity ?? 0), 0);

  async function add(close: () => void) {
    setBusy(true);
    try {
      // Binders first: a card added to a binder that doesn't exist yet counts as Main, and nothing
      // would move it later. Existing binders keep their name — a restore never renames yours.
      if (binders?.binders.length) {
        const now = await get<{ binders?: { id: string }[] }>('/api/settings').catch(() => ({} as { binders?: { id: string }[] }));
        const have = new Set((now.binders ?? []).map((b) => b.id));
        const missing = binders.binders.filter((b) => !have.has(b.id));
        if (missing.length) await put('/api/settings', { binders: [...(now.binders ?? []), ...missing] });
      }
      const res = await post<{ added: number }>('/api/import/add', {
        items: toAdd.map((x) => ({
          cardId: x.cardId, variant: x.variant, condition: x.row.condition, grader: x.row.grader, grade: x.row.grade, quantity: x.row.quantity,
          costBasis: x.row.paid, acquiredAt: x.row.date, notes: x.row.notes, language: x.row.language === 'zh' ? 'zh' : null, customValue: x.row.myValue,
          binderId: x.row.binderId ?? null,
        })),
      });
      invalidate('/api/');
      revealCards(toAdd.slice(0, 5).map((x) => x.card?.image));
      toast(`Added ${cards(res.added)}. To undo, use Remove all in History.`);
      close();
    } catch {
      toast("Couldn't add the cards. Nothing was changed.");
      setBusy(false);
    }
  }

  const shown = (items ?? []).filter((x) => x.status === filter);
  return (
    <Sheet title="Import cards" onClose={onClose} class="import-sheet"
      footer={items ? (close) => (
        <div class="import-foot">
          <button class="btn" onClick={close}>Cancel</button>
          <button class="btn primary" disabled={!addCount || busy} onClick={() => add(close)}>{addCount ? `Add ${cards(addCount)}` : 'Nothing to add'}</button>
        </div>
      ) : undefined}>
      <div class="sheet-body">
      <input ref={input} type="file" accept=".csv,.json,text/csv,text/plain,application/json" hidden onChange={(e) => choose((e.target as HTMLInputElement).files?.[0])} />
      {reading != null ? (
        <p class="muted import-status" role="status">Reading {reading.toLocaleString()} rows…</p>
      ) : !items ? (
        <div class="import-pick">
          <p class="muted">A Comps backup file, a CSV from Comps, TCGplayer or Collectr, or any sheet with a card name column. Cards are only added: nothing you already have is changed.</p>
          {error && <p class="import-error" role="alert">{error}</p>}
          <button class="btn primary" onClick={() => input.current?.click()}>Choose a file</button>
        </div>
      ) : (
        <>
          <div class="import-head muted">{format} · {(items.length).toLocaleString()} rows</div>
          <div class="chips" role="group" aria-label="Show">
            {([['ready', 'Ready'], ['check', 'Check'], ['missing', 'Not found']] as const).map(([f, label]) => (
              <button class="chip" aria-pressed={filter === f} aria-label={`${label}, ${cards(count(f))}`} onClick={() => setFilter(f)}>{label} <b class="num">{count(f).toLocaleString()}</b></button>
            ))}
          </div>
          <label class="stock-switch import-skip">
            <span>Skip cards I already have</span>
            <span class="switch"><input type="checkbox" checked={skipHave} onChange={(e) => setSkipHave((e.target as HTMLInputElement).checked)} /><span /></span>
          </label>
          {filter === 'check' && count('check') > 0 && <p class="muted import-note">Check rows aren't added. Remove the ones that are wrong; the rest need picking by hand for now.</p>}
          <div class="import-rows">
            {shown.slice(0, 300).map((x) => {
              const dup = x.status === 'ready' && skipHave && alreadyHave(x);
              return (
                <div class={`row import-row${dup ? ' dim' : ''}`} key={x.row.line + x.cardId}>
                  {x.card ? <Thumb card={x.card} /> : <div class="thumb import-blank" aria-hidden="true" />}
                  <div class="row-main">
                    <div class="row-title"><span class="t">{x.card?.name ?? x.row.name ?? 'Unknown card'}</span></div>
                    <div class="row-sub">{x.card ? cardLine(x.card) : `File: "${x.row.line}"`}</div>
                    {x.card && x.status !== 'ready' && <div class="row-meta muted">File: "{x.row.line}"</div>}
                    {dup ? <div class="row-meta muted">Already in your collection</div> : x.reasons.length > 0 && <div class="row-meta muted">{x.reasons.join(' · ')}</div>}
                  </div>
                  {x.status !== 'missing' && <span class="qty num">×{x.row.quantity}</span>}
                  {x.status !== 'missing' && <GradeBadge grader={x.row.grader} grade={x.row.grade} condition={x.row.condition} sealed={x.card?.sealed} />}
                  {x.status === 'check' && (
                    <button class="btn icon sm" aria-label={`Remove ${x.card?.name ?? 'row'}`} onClick={() => setItems(items.filter((y) => y !== x))}><IconX size={14} /></button>
                  )}
                </div>
              );
            })}
            {shown.length > 300 && <p class="muted import-note">And {(shown.length - 300).toLocaleString()} more.</p>}
            {!shown.length && <p class="muted import-note">Nothing here.</p>}
          </div>
        </>
      )}
      </div>
    </Sheet>
  );
}
