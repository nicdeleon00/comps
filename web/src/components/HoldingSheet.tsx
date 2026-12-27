import { useMemo, useState } from 'preact/hooks';
import { useData, post, patch, del, invalidate } from '../lib/api';
import { money, cardApi, isJumbo } from '../lib/format';
import type { CardDetail, Holding, Grades } from '../lib/types';
import { Sheet, Segmented, Field, MoneyInput, toast } from './ui';
import { Thumb } from './Thumb';
import { GiveCard } from './Gifts';
import { openPalette } from './Palette';
import { useBinders, binderOf, lastBinder, MAIN } from '../lib/binders';
import { saveSale } from '../lib/sales';
import { revealCards, celebrateSale } from '../lib/celebrate';
import { estimateFees } from '../lib/saleMath';

const GRADERS = ['PSA', 'BGS', 'CGC', 'SGC'];
const GRADES = ['10', '9.5', '9', '8.5', '8', '7', '6', '5'];
const CONDITIONS = ['NM', 'LP', 'MP', 'HP', 'DMG'] as const;

/** A raw copy uses a real price for its condition when known, otherwise the Near Mint price (never a made-up cut). */
function estimate(raw: number | null | undefined, g: Grades | null | undefined, grader: string | null, grade: string | null, cond: string, byCond?: Record<string, number> | null) {
  if (grader && grade) {
    const n = Number(grade);
    const key = n >= 10 ? ({ BGS: 'bgs10', CGC: 'cgc10', SGC: 'sgc10' } as Record<string, keyof Grades>)[grader] ?? 'psa10' : n >= 9.5 ? 'g95' : n >= 9 ? 'g9' : n >= 8 ? 'g8' : 'g7';
    return g?.[key] ?? (n >= 10 ? g?.psa10 : null) ?? raw ?? null;
  }
  return (cond !== 'NM' ? byCond?.[cond] : null) ?? raw ?? null;
}

/**
 * Add or edit a holding. Pass `holding` to edit, or `cardId` to add. Editing can swap in the
 * right card when a scan matched the wrong one (it keeps its place in History).
 */
export function HoldingSheet({ cardId: startCard, holding, onClose }: { cardId: string; holding?: Holding; onClose: () => void }) {
  const [cardId, setCardId] = useState(startCard);
  const { data } = useData<CardDetail>(cardApi(cardId));
  const swapped = Boolean(holding && cardId !== holding.cardId);
  const [variant, setVariant] = useState<string | null>(holding?.variant ?? null);
  const [graded, setGraded] = useState<'raw' | 'graded'>(holding?.grader ? 'graded' : 'raw');
  const [grader, setGrader] = useState(holding?.grader ?? 'PSA');
  const jumboRawOnly = isJumbo(data?.card.set) && !holding?.grader;
  const [grade, setGrade] = useState(holding?.grade ?? '10');
  const [cond, setCond] = useState(holding?.condition ?? 'NM');
  const [qty, setQty] = useState(holding?.quantity ?? 1);
  const [cost, setCost] = useState(holding?.costBasis != null ? String(holding.costBasis) : '');
  const [date, setDate] = useState(holding?.acquiredAt ?? new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState(holding?.notes ?? '');
  const [lang, setLang] = useState<'card' | 'zh'>(holding?.language === 'zh' ? 'zh' : 'card');
  const [mine, setMine] = useState(holding?.customValue != null ? String(holding.customValue) : '');
  const [saving, setSaving] = useState(false);
  // Binder: the card's own, or for a new card the binder you last viewed (Main from All).
  const binders = useBinders();
  const [binder, setBinder] = useState<string>(() => (holding ? binderOf(holding.binderId, binders.own) : lastBinder.get() !== 'all' ? lastBinder.get() : MAIN));

  const v = useMemo(() => {
    if (!data) return null;
    // Unless a printing is picked: the regular one, never 1st Edition while another exists.
    const regular = data.variants.find((x) => !/^1stEdition/i.test(x.variant)) ?? data.variants[0];
    return (variant ? data.variants.find((x) => x.variant === variant) : null) ?? regular ?? null;
  }, [data, variant]);
  const market = estimate(v?.price, v?.grades, graded === 'graded' ? grader : null, graded === 'graded' ? grade : null, cond, v?.cond);
  // Played, but no price for that condition yet: the estimate is the Near Mint price, and says so.
  const nmOnly = graded !== 'graded' && cond !== 'NM' && !v?.cond?.[cond] && v?.price != null;
  // Your own value wins; a Chinese card has no market price.
  const unit = mine !== '' ? Number(mine) : lang === 'zh' ? null : market;

  // Sealed products have one printing and no condition, grade or language.
  const sealed = Boolean(data?.sealed);

  const [selling, setSelling] = useState(false);
  const [sold, setSold] = useState({ price: '', fees: '', qty: 1, date: new Date().toISOString().slice(0, 10) });
  const { data: costs } = useData<{ sellFeePct: number; sellFixed: number }>('/api/settings');
  const feeGuess = costs ? estimateFees(Number(sold.price), sold.qty, Number(costs.sellFeePct), Number(costs.sellFixed)) : 0;
  // The sale is written down first; only then do the copies leave the collection.
  const sell = async (close: () => void) => {
    if (!holding) return;
    const qtySold = Math.min(sold.qty, holding.quantity);
    setSaving(true);
    try {
      saveSale({
        id: crypto.randomUUID(), card_id: holding.cardId, name: holding.name, set_name: holding.setName ?? null, number: holding.number ?? null,
        image: holding.imageUrl ?? holding.image ?? null, variant: holding.variant ?? null, grader: holding.grader ?? null, grade: holding.grade ?? null,
        condition: holding.condition ?? 'NM', language: holding.language ?? null, quantity: qtySold, price: Number(sold.price), fees: Number(sold.fees) || 0,
        cost: holding.costBasis ?? null, sold_at: sold.date, created_at: Date.now(), deleted: false,
      });
      if (qtySold >= holding.quantity) await del(`/api/collection/${holding.id}`);
      else await patch(`/api/collection/${holding.id}`, { quantity: holding.quantity - qtySold });
      invalidate('/api/');
      celebrateSale(`+${money(Number(sold.price) * qtySold - (Number(sold.fees) || 0))}`);
      toast('Sale recorded. It’s under Sales.');
      close();
    } catch (e) {
      toast((e as Error).message);
    } finally { setSaving(false); }
  };

  const save = async (close: () => void) => {
    setSaving(true);
    const card = swapped && data ? { name: data.card.name, setName: data.card.set ?? null, number: data.card.number ?? null, image: data.card.image ?? null } : {};
    const body = {
      cardId, ...card, variant: v?.variant ?? variant, grader: graded === 'graded' ? grader : null, grade: graded === 'graded' ? grade : null,
      condition: graded === 'graded' ? 'NM' : cond, quantity: qty, costBasis: cost === '' ? null : Number(cost), acquiredAt: date, notes: notes || null,
      language: lang === 'zh' ? 'zh' : null, customValue: mine === '' ? null : Number(mine),
      binderId: binders.all.some((b) => b.id === binder) && binder !== MAIN ? binder : null,
    };
    try {
      if (holding) await patch(`/api/collection/${holding.id}`, body);
      else { await post('/api/collection', body); revealCards([data?.card.imageLarge ?? data?.card.image]); }
      invalidate('/api/');
      toast(holding ? 'Saved' : `Added ${data?.card.name ?? 'card'}`);
      close();
    } catch (e) {
      toast((e as Error).message);
    } finally { setSaving(false); }
  };

  const remove = async (close: () => void) => {
    if (!holding) return;
    await del(`/api/collection/${holding.id}`);
    invalidate('/api/');
    toast('Removed from collection');
    close();
  };

  return (
    <Sheet title={holding ? 'Edit holding' : 'Add to collection'} onClose={onClose}
      footer={(close) => (
        <>
          {holding && !selling && <button class="btn danger push-left" onClick={() => remove(close)}>Remove</button>}
          {holding && !selling && !swapped && <button class="btn" onClick={() => setSelling(true)}>Record a sale</button>}
          <button class="btn" onClick={selling ? () => setSelling(false) : close}>{selling ? 'Back' : 'Cancel'}</button>
          {selling
            ? <button class="btn primary" disabled={saving || sold.price === '' || !(Number(sold.price) >= 0)} onClick={() => sell(close)}>Record sale</button>
            : <button class="btn primary" disabled={saving || !data} onClick={() => save(close)}>{holding ? 'Save' : 'Add'}</button>}
        </>
      )}>
      <div class={`sheet-body ${sealed ? 'hs-sealed' : ''}`}>
        {data && (
          <div class="hs-card">
            <Thumb card={data.card} size="md" banner={lang === 'zh' ? 'Chinese' : undefined} />
            <div class="hs-card-main">
              <div class="hs-card-name ellipsis">{data.card.name}</div>
              <div class="hs-card-sub">{data.card.set}{data.card.number ? ` · #${data.card.number}` : ''}{sealed ? (data.card.set ? ' · Sealed' : 'Sealed') : ''}</div>
              <div class="hs-card-value">
                <span class="muted">{mine !== '' ? 'Your value ' : nmOnly ? 'Near Mint price ' : 'Est. value '}</span><b class="num">{lang === 'zh' && mine === '' ? 'No price' : money(unit)}</b>{qty > 1 && <span class="muted"> × {qty} = <b class="num strong">{money(unit != null ? unit * qty : null)}</b></span>}
              </div>
              {holding && !sealed && (
                <button class="btn sm hs-swap"
                  onClick={() => openPalette({ placeholder: 'Find the right card', onPick: (c) => { setCardId(c.id); setVariant(null); } })}>
                  {swapped ? 'Pick a different card' : 'Wrong card? Change it'}
                </button>
              )}
            </div>
          </div>
        )}
        {swapped && holding && (
          <div class="hs-hint hs-was">
            Was {holding.name}{holding.setName ? ` · ${holding.setName}` : ''}{holding.number ? ` #${holding.number}` : ''}. Saves as this card, in the same place in History.
          </div>
        )}
        {selling && holding && (
          <div class="hs-form">
            <div class="hs-numbers">
              <Field label="Sold for (each)"><MoneyInput value={sold.price} onValue={(price) => setSold({ ...sold, price })} placeholder="0.00" /></Field>
              <Field label="Fees and shipping (total)"><MoneyInput value={sold.fees} onValue={(fees) => setSold({ ...sold, fees })} placeholder="0.00" /></Field>
              {holding.quantity > 1 && <Field label={`How many of ${holding.quantity}`}>
                <input class="input num" type="number" min={1} max={holding.quantity} value={sold.qty} onInput={(e) => setSold({ ...sold, qty: Math.min(holding.quantity, Math.max(1, Number((e.target as HTMLInputElement).value) || 1)) })} />
              </Field>}
              <Field label="Sold on"><input class="input" type="date" value={sold.date} onInput={(e) => setSold({ ...sold, date: (e.target as HTMLInputElement).value })} /></Field>
            </div>
            {feeGuess > 0 && <button type="button" class="link-btn" onClick={() => setSold({ ...sold, fees: feeGuess.toFixed(2) })}>Use an estimate of fees: {money(feeGuess)}</button>}
            <div class="hs-hint">{holding.costBasis == null ? 'You didn’t record what you paid, so no profit is worked out.' : `You paid ${money(holding.costBasis)} each.`}</div>
          </div>
        )}
        <div class="hs-form" hidden={selling}>
          {data && data.variants.length > 1 && (
            <Field label="Printing">
              <Segmented value={v?.variant ?? ''} options={data.variants.map((x) => ({ value: x.variant, label: x.label || 'Standard' }))} onChange={setVariant} scroll />
            </Field>
          )}
          {!sealed && <>
          <Field label="Language">
            <Segmented value={lang} options={[{ value: 'card', label: 'As listed' }, { value: 'zh', label: 'Chinese' }]} onChange={setLang} />
          </Field>
          {lang === 'zh' && (
            <div class="hs-hint hs-pull">
              Chinese cards have no market price here. It's shown with a CHINESE banner, valued at what you put in Your value (or not at all), and it doesn't count toward master sets.
            </div>
          )}
          {/* Jumbo cards are tracked raw (no honest graded prices); a grade already saved is kept and shown. */}
          {jumboRawOnly ? (
            <div class="hs-hint">Jumbo cards are tracked raw.</div>
          ) : (
            <Field label="Condition">
              <Segmented value={graded} options={[{ value: 'raw', label: 'Raw' }, { value: 'graded', label: 'Graded' }]} onChange={setGraded} />
            </Field>
          )}
          {graded === 'raw' ? (
            <Segmented value={cond} options={CONDITIONS.map((c) => ({ value: c, label: c }))} onChange={setCond} />
          ) : (
            <div class="hs-pair">
              <Field label="Grader">
                <select class="select" value={grader} onChange={(e) => setGrader((e.target as HTMLSelectElement).value)}>
                  {GRADERS.map((g) => <option value={g}>{g}</option>)}
                </select>
              </Field>
              <Field label="Grade">
                <select class="select" value={grade} onChange={(e) => setGrade((e.target as HTMLSelectElement).value)}>
                  {GRADES.map((g) => <option value={g}>{g}</option>)}
                </select>
              </Field>
            </div>
          )}
          </>}
          <div class="hs-numbers">
            <Field label="Quantity">
              <input class="input num" type="number" min={1} value={qty} onInput={(e) => setQty(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} />
            </Field>
            <Field label="Paid (each)">
              <MoneyInput value={cost} onValue={setCost} placeholder="0.00" />
            </Field>
            <Field label="Acquired">
              <input class="input" type="date" value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
            </Field>
          </div>
          <Field label={lang === 'zh' ? 'Your value (each)' : 'Your value (each, optional: replaces the market price)'}>
            <MoneyInput value={mine} onValue={setMine} placeholder={lang === 'zh' ? 'None' : market != null ? market.toFixed(2) : '0.00'} />
          </Field>
          {binders.all.length > 1 && (
            <Field label="Binder">
              <select class="select" style={{ height: 38 }} value={binder} onChange={(e) => setBinder((e.target as HTMLSelectElement).value)}>
                {binders.all.map((b) => <option value={b.id}>{b.name}</option>)}
              </select>
            </Field>
          )}
          {holding && !swapped && <GiveCard holdingId={holding.id} quantity={holding.quantity} onDone={onClose} />}
          <Field label="Notes">
            <input class="input" value={notes} placeholder="Cert number, where you bought it…" onInput={(e) => setNotes((e.target as HTMLInputElement).value)} />
          </Field>
        </div>
      </div>
    </Sheet>
  );
}
