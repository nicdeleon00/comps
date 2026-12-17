import { useRef, useState } from 'preact/hooks';
import { patch, invalidate } from '../lib/api';
import { money } from '../lib/format';
import type { Holding } from '../lib/types';
import { Sheet, MoneyInput, toast } from './ui';
import { Thumb } from './Thumb';

const PAGE = 50;

/** "What you paid": copies with no price paid, most valuable first. Saves on blur; nothing is ever guessed (docs/design/profit.md). */
export function PaidSheet({ items, onClose }: { items: Holding[]; onClose: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [limit, setLimit] = useState(PAGE);
  const saved = useRef(new Set<string>());
  const save = async (h: Holding) => {
    const v = (vals[h.id] ?? '').trim();
    const n = Number(v);
    if (v === '' || !Number.isFinite(n) || n < 0) return;
    try { await patch(`/api/collection/${h.id}`, { costBasis: n }); saved.current.add(h.id); } catch { /* kept to retry on the next blur */ }
  };
  const done = (close: () => void) => {
    if (saved.current.size) { invalidate('/api/'); toast(`Saved what you paid for ${saved.current.size} card${saved.current.size === 1 ? '' : 's'}.`); }
    close();
  };
  return (
    <Sheet title="What you paid" onClose={() => { if (saved.current.size) invalidate('/api/'); onClose(); }} footer={(close) => <button class="btn primary" onClick={() => done(close)}>Done</button>}>
      {!items.length ? <p class="muted">Every card has a price paid.</p> : <>
        <p class="muted">Only you see this. Leave a card empty if you don't know.</p>
        <div class="paid-list">
          {items.slice(0, limit).map((h) => (
            <div class="row paid-row" key={h.id}>
              <Thumb card={{ id: h.cardId, name: h.name, game: h.game, image: h.imageUrl, set: h.setName, number: h.number }} />
              <div class="row-main"><div class="row-title"><span class="t">{h.name}</span>{h.quantity > 1 && <span class="qty">×{h.quantity}</span>}</div>
                <div class="row-sub">{h.setName}{h.number ? ` · #${h.number}` : ''}{h.grader ? ` · ${h.grader} ${h.grade}` : h.condition && h.condition !== 'NM' ? ` · ${h.condition}` : ''}</div></div>
              <div class="paid-input">
                <MoneyInput value={vals[h.id] ?? ''} onValue={(v) => setVals({ ...vals, [h.id]: v })} onBlur={() => save(h)} placeholder="Paid each" aria-label={`Paid each for ${h.name}`} />
                {h.value != null && <div class="row-meta">Market {money(h.value)}</div>}
              </div>
            </div>
          ))}
        </div>
        {items.length > limit && <button class="btn" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
      </>}
    </Sheet>
  );
}
