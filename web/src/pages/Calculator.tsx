import { useEffect, useState } from 'preact/hooks';
import { money } from '../lib/format';
import type { Card } from '../lib/types';
import { side } from '../lib/deal';
import { openPalette } from '../components/Palette';
import { Thumb } from '../components/Thumb';
import { MoneyInput } from '../components/ui';
import { IconPlus, IconX } from '../components/icons';
import { Header } from './shared';

type Row = { card: Card; quantity: number };
type Pile = { rows: Row[]; pct: number; cash: string };
const empty: Pile = { rows: [], pct: 100, cash: '' };

function PileView({ title, pile, set }: { title: string; pile: Pile; set: (p: Pile) => void }) {
  const t = side(pile.rows.map((r) => ({ price: r.card.price ?? null, quantity: r.quantity })), pile.pct, Number(pile.cash) || 0);
  const add = () => openPalette({ placeholder: `Add to "${title}"`, onPick: (card) => set({ ...pile, rows: [...pile.rows, { card, quantity: 1 }] }) });
  return (
    <section class="section">
      <div class="section-head"><h2>{title}</h2><span class="section-note num">{money(t.counted)}</span></div>
      <div class="list">
        {pile.rows.map((r, i) => (
          <div class="row calc-row" key={`${r.card.id}-${i}`}>
            <Thumb card={r.card} />
            <div class="row-main"><div class="row-title ellipsis">{r.card.name}</div><div class="row-sub">{r.card.set}{r.card.number ? ` · #${r.card.number}` : ''}</div></div>
            <input class="input num calc-qty" type="number" min={1} aria-label={`How many ${r.card.name}`} value={r.quantity}
              onInput={(e) => set({ ...pile, rows: pile.rows.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Number((e.target as HTMLInputElement).value) || 1) } : x)) })} />
            <div class="row-right"><div class="row-value">{money(r.card.price)}</div></div>
            <button class="btn icon sm" aria-label={`Remove ${r.card.name}`} onClick={() => set({ ...pile, rows: pile.rows.filter((_, j) => j !== i) })}><IconX size={14} /></button>
          </div>
        ))}
      </div>
      <div class="calc-controls">
        <button class="btn" onClick={add}><IconPlus size={16} />Add a card</button>
        <label>At <input class="input num calc-qty" type="number" min={0} max={200} value={pile.pct} onInput={(e) => set({ ...pile, pct: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) })} />% of market</label>
        <label>Cash <MoneyInput value={pile.cash} onValue={(cash) => set({ ...pile, cash })} placeholder="0" /></label>
      </div>
      {pile.pct !== 100 && <p class="muted ms-note">Market {money(t.market)}</p>}
      {t.unpriced > 0 && <p class="muted ms-note">{t.unpriced} card{t.unpriced === 1 ? ' has' : 's have'} no market price and {t.unpriced === 1 ? 'isn’t' : 'aren’t'} counted.</p>}
    </section>
  );
}

/** For a trade or an offer at a show: what each side is worth today, and the gap. Nothing is saved to your account. */
export function CalculatorPage() {
  const [give, setGive] = useState<Pile>(empty);
  const [get, setGet] = useState<Pile>(empty);
  useEffect(() => { document.title = 'Calculator · Comps'; }, []);
  const total = (p: Pile) => side(p.rows.map((r) => ({ price: r.card.price ?? null, quantity: r.quantity })), p.pct, Number(p.cash) || 0).counted;
  const gap = total(get) - total(give);
  const any = give.rows.length || get.rows.length;
  return (
    <div class="page">
      <Header title="Trade calculator"><span>Both sides at today’s Near Mint prices. Set a percentage to work out an offer.</span></Header>
      {any > 0 && <p class="calc-verdict" role="status">{Math.abs(gap) < 0.5 ? 'Even.' : <>You come out <b class={gap > 0 ? 'up' : 'down'}>{money(Math.abs(gap))} {gap > 0 ? 'ahead' : 'behind'}</b>.</>}</p>}
      <PileView title="You give" pile={give} set={setGive} />
      <PileView title="You get" pile={get} set={setGet} />
    </div>
  );
}
