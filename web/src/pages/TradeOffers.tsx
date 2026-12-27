import { useEffect, useMemo, useState } from 'preact/hooks';
import { Link } from '../lib/router';
import { money, ago } from '../lib/format';
import { tradersById, listOf, sharedCollection, sendOffer, respond, messages as loadMessages, sendMessage, values, balance, sideTotal, STATUS_LABEL, type Trader, type TradeCard, type Offer, type Message } from '../lib/trade';
import { Thumb } from '../components/Thumb';
import { openPalette } from '../components/Palette';
import { Segmented, Empty, SkRows, Sheet, Field, MoneyInput, toast } from '../components/ui';
import { IconTrade, IconPlus, IconX, IconStack } from '../components/icons';
import { useAsync, Avatar, cardOf, sameCard, displayName, withValues, fromCatalog } from './tradeShared';
import { CollectionPicker } from './TradeMyList';

/** Putting an offer together, and the offers either way.
 *
 * Split out of Trade.tsx, which had grown to 791 lines. The code is unchanged.
 */

type CashMode = 'none' | 'add' | 'ask';

export function Composer({ other, initialGive = [], initialGet = [], initialCash = 0, counterOf, theirCards, onClose, onSent }: {
  me: Trader; other: Trader; initialGive?: TradeCard[]; initialGet?: TradeCard[]; initialCash?: number; counterOf?: string;
  theirCards?: TradeCard[]; onClose: () => void; onSent: () => void;
}) {
  const [give, setGive] = useState<TradeCard[]>(initialGive);
  const [getCards, setGet] = useState<TradeCard[]>(initialGet);
  const [cashMode, setCashMode] = useState<CashMode>(initialCash > 0 ? 'add' : initialCash < 0 ? 'ask' : 'none');
  const [cash, setCash] = useState(initialCash ? String(Math.abs(initialCash)) : '');
  const [message, setMessage] = useState('');
  const [picker, setPicker] = useState<null | 'mine' | 'theirs'>(null);
  const [busy, setBusy] = useState(false);
  const [their, setTheir] = useState<TradeCard[] | null>(theirCards ?? null);

  useEffect(() => { withValues(give).then((v) => v !== give && setGive(v)); }, [give.length]);
  useEffect(() => { withValues(getCards).then((v) => v !== getCards && setGet(v)); }, [getCards.length]);
  useEffect(() => {
    if (their) return;
    Promise.all([listOf(other.user_id), other.share_collection ? sharedCollection(other.user_id).catch(() => []) : Promise.resolve([])])
      .then(([l, c]) => setTheir([...l.filter((x) => x.kind === 'have'), ...c.map((x) => ({ ...x, id: undefined, holding_id: undefined }))]))
      .catch(() => setTheir([]));
  }, []);

  const cashValue = cashMode === 'none' ? 0 : (Number(cash) || 0) * (cashMode === 'add' ? 1 : -1);
  const b = balance(give, getCards, cashValue);
  const add = (side: 'give' | 'get', cards: TradeCard[]) => {
    const set = side === 'give' ? setGive : setGet;
    set((cur) => [...cur, ...cards.filter((c) => !cur.some((x) => sameCard(x, c))).map((c) => ({ ...c, quantity: Math.min(c.quantity || 1, 1) || 1 }))]);
  };
  const any = (side: 'give' | 'get') => openPalette({ placeholder: side === 'give' ? 'A card you’ll give' : `A card you want from ${displayName(other)}`, onPick: (c) => add(side, [fromCatalog(c)]) });
  const send = async () => {
    setBusy(true);
    try {
      await sendOffer(other.user_id, give, getCards, cashValue, message, counterOf);
      toast(counterOf ? 'Counteroffer sent' : `Offer sent to ${displayName(other)}`);
      onSent();
    } catch (e) { toast((e as Error).message); setBusy(false); }
  };
  const ready = (give.length > 0 || getCards.length > 0) && !busy;

  if (picker === 'mine') {
    return <CollectionPicker title="Cards you’ll give" initial={give} onClose={() => setPicker(null)} onDone={(cards) => { add('give', cards); }} />;
  }
  return (
    <Sheet title={counterOf ? `Counteroffer to ${displayName(other)}` : `Offer to ${displayName(other)}`} class="tr-sheet wide" onClose={onClose} footer={(close) => (
      <>
        <button class="btn" onClick={close}>Cancel</button>
        <button class="btn primary" disabled={!ready} onClick={send}>{busy ? 'Sending…' : counterOf ? 'Send counteroffer' : 'Send offer'}</button>
      </>
    )}>
      <div class="sheet-body tr-compose">
        <div class="tr-sides">
          <Side title="You give" cards={give} total={sideTotal(give)} onRemove={(c) => setGive((g) => g.filter((x) => x !== c))} onQty={(c, q) => setGive((g) => g.map((x) => (x === c ? { ...x, quantity: q } : x)))}
            actions={<><button class="btn sm" onClick={() => setPicker('mine')}><IconStack size={14} />My collection</button><button class="btn sm" onClick={() => any('give')}><IconPlus size={14} />Any card</button></>} />
          <Side title={`You get from ${displayName(other)}`} cards={getCards} total={sideTotal(getCards)} onRemove={(c) => setGet((g) => g.filter((x) => x !== c))} onQty={(c, q) => setGet((g) => g.map((x) => (x === c ? { ...x, quantity: q } : x)))}
            actions={<><button class="btn sm" onClick={() => any('get')}><IconPlus size={14} />Any card</button></>}
            suggestions={(their ?? []).filter((c) => !getCards.some((x) => sameCard(x, c))).slice(0, 24)} onSuggest={(c) => add('get', [c])} />
        </div>

        <div class="tr-cash">
          <Segmented value={cashMode} label="Cash" onChange={setCashMode} options={[{ value: 'none', label: 'No cash' }, { value: 'add', label: 'I add cash' }, { value: 'ask', label: 'I ask for cash' }]} />
          {cashMode !== 'none' && <MoneyInput value={cash} onValue={setCash} placeholder="0" aria-label="Cash amount" />}
        </div>

        <Balance give={b.give} get={b.get} diff={b.diff} />

        <Field label="Message (optional)">
          <textarea class="input" rows={2} maxLength={500} value={message} placeholder="Condition notes, where to meet, shipping…" onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)} />
        </Field>
        <p class="muted tr-fine">Values are today’s market prices. {displayName(other)} can accept, decline or send a counteroffer. Nothing changes in either collection.</p>
      </div>
    </Sheet>
  );
}

function Side({ title, cards, total, onRemove, onQty, actions, suggestions, onSuggest }: {
  title: string; cards: TradeCard[]; total: number; onRemove: (c: TradeCard) => void; onQty: (c: TradeCard, q: number) => void;
  actions: preact.ComponentChildren; suggestions?: TradeCard[]; onSuggest?: (c: TradeCard) => void;
}) {
  return (
    <section class="tr-side">
      <div class="tr-side-head"><h4>{title}</h4><span class="num">{money(total)}</span></div>
      {!cards.length && <div class="tr-side-empty muted">No cards yet</div>}
      {cards.map((c, i) => (
        <div class="tr-line" key={c.card_id + i}>
          <Thumb card={cardOf(c)} />
          <div class="tr-line-main">
            <div class="ellipsis"><b>{c.name}</b></div>
            <div class="muted ellipsis">{[c.set_name, c.number && `#${c.number}`, c.variant === 'sealed' ? 'Sealed' : c.grader ? `${c.grader} ${c.grade}` : c.condition].filter(Boolean).join(' · ')}</div>
          </div>
          <select class="select sm tr-qty" value={c.quantity} onChange={(e) => onQty(c, Number((e.target as HTMLSelectElement).value))} aria-label="Copies">
            {Array.from({ length: Math.max(10, c.quantity) }, (_, k) => k + 1).map((n) => <option value={n}>×{n}</option>)}
          </select>
          <span class="num tr-line-val">{c.value != null ? money(c.value * c.quantity) : '—'}</span>
          <button class="btn icon sm" onClick={() => onRemove(c)} aria-label={`Remove ${c.name}`}><IconX size={14} /></button>
        </div>
      ))}
      <div class="tr-side-actions">{actions}</div>
      {suggestions && suggestions.length > 0 && (
        <div class="tr-suggest">
          <div class="muted tr-suggest-title">Their cards</div>
          <div class="tr-suggest-row">
            {suggestions.map((c, i) => (
              <button type="button" class="tr-suggest-card" key={c.card_id + i} onClick={() => onSuggest?.(c)} title={`Add ${c.name}`}>
                <Thumb card={cardOf(c)} size="md" />
                <span class="ellipsis">{c.name}</span>
                {c.value != null && <span class="num muted">{money(c.value)}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function Balance({ give, get, diff }: { give: number; get: number; diff: number }) {
  const total = give + get || 1;
  const even = Math.abs(diff) <= Math.max(1, total * 0.03);
  return (
    <div class="tr-balance">
      <div class="tr-balance-bar" aria-hidden="true">
        <i class="out" style={{ width: `${(give / total) * 100}%` }} />
        <i class="in" style={{ width: `${(get / total) * 100}%` }} />
      </div>
      <div class="tr-balance-text">
        <span>You give <b class="num">{money(give)}</b></span>
        <span class={`tr-verdict ${even ? 'even' : diff > 0 ? 'over' : 'under'}`}>{even ? 'About even' : diff > 0 ? `You give ${money(diff)} more` : `You get ${money(-diff)} more`}</span>
        <span>You get <b class="num">{money(get)}</b></span>
      </div>
    </div>
  );
}


export function view(o: Offer, me: string) {
  const sent = o.from_user === me;
  return { sent, other: sent ? o.to_user : o.from_user, youGive: sent ? o.give : o.get, youGet: sent ? o.get : o.give, cashOut: sent ? o.cash : -o.cash };
}

export function OffersTab({ me, list, loading }: { me: Trader; list?: Offer[]; loading: boolean }) {
  const [box, setBox] = useState<'received' | 'sent' | 'done'>('received');
  const [open, setOpen] = useState<Offer | null>(null);
  const people = useAsync(() => tradersById([...new Set((list ?? []).flatMap((o) => [o.from_user, o.to_user]))]), [(list ?? []).map((o) => o.id).join()]);
  const byId = useMemo(() => new Map((people.data ?? []).map((t) => [t.user_id, t])), [people.data]);
  const shown = (list ?? []).filter((o) => (box === 'done' ? o.status !== 'open' : o.status === 'open' && (box === 'received' ? o.to_user === me.user_id : o.from_user === me.user_id)));
  const n = (b: typeof box) => (list ?? []).filter((o) => (b === 'done' ? o.status !== 'open' : o.status === 'open' && (b === 'received' ? o.to_user === me.user_id : o.from_user === me.user_id))).length;

  useEffect(() => { if (open) setOpen((list ?? []).find((o) => o.id === open.id) ?? open); }, [list]);

  return (
    <>
      <div class="toolbar">
        <Segmented value={box} label="Offers" onChange={setBox} options={[{ value: 'received', label: 'Received', count: n('received') || undefined }, { value: 'sent', label: 'Sent', count: n('sent') || undefined }, { value: 'done', label: 'Past' }]} />
      </div>
      {loading && !list && <SkRows n={4} />}
      {list && !shown.length && (
        <Empty icon={<IconTrade size={26} />} title={box === 'received' ? 'No offers waiting' : box === 'sent' ? 'No offers out' : 'Nothing here yet'}
          action={box !== 'done' ? <Link class="btn" href="/trade">Browse traders</Link> : undefined}>
          {box === 'received' ? 'Offers other traders send you show up here.' : box === 'sent' ? 'Open a trader, pick cards and make an offer.' : 'Accepted, declined and cancelled offers.'}
        </Empty>
      )}
      <div class="tr-offers">
        {shown.map((o) => {
          const v = view(o, me.user_id);
          const t = byId.get(v.other);
          const b = balance(v.youGive, v.youGet, v.cashOut);
          return (
            <button type="button" class="tr-offer" key={o.id} onClick={() => setOpen(o)}>
              <Avatar t={t} />
              <span class="tr-offer-main">
                <span class="tr-offer-who"><b>{displayName(t)}</b><span class={`tr-status ${o.status}`}>{o.status === 'open' ? (v.sent ? 'Waiting on them' : 'Waiting on you') : STATUS_LABEL[o.status]}</span></span>
                <span class="muted">{o.parent_id ? 'Counteroffer · ' : ''}You give {v.youGive.length} card{v.youGive.length === 1 ? '' : 's'}{v.cashOut > 0 ? ` + ${money(v.cashOut)}` : ''} · get {v.youGet.length}{v.cashOut < 0 ? ` + ${money(-v.cashOut)}` : ''} · {ago(o.updated_at)}</span>
              </span>
              <span class="tr-fan" aria-hidden="true">{[...v.youGet, ...v.youGive].slice(0, 3).map((c, i) => <span style={{ '--i': i }}><Thumb card={cardOf(c)} /></span>)}</span>
              {b.get > 0 && <span class="tr-offer-val"><b class="num">{money(b.get)}</b><small class="muted">you get</small></span>}
            </button>
          );
        })}
      </div>
      {open && <OfferSheet o={open} me={me} other={byId.get(view(open, me.user_id).other) ?? null} onClose={() => setOpen(null)} />}
    </>
  );
}

function OfferSheet({ o, me, other, onClose }: { o: Offer; me: Trader; other: Trader | null; onClose: () => void }) {
  const v = view(o, me.user_id);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [countering, setCountering] = useState(false);
  const [youGive, setYouGive] = useState(v.youGive);
  const [youGet, setYouGet] = useState(v.youGet);
  const load = () => loadMessages(o.id).then(setMsgs).catch(() => setMsgs([]));
  useEffect(() => { load(); const t = setInterval(load, 20_000); return () => clearInterval(t); }, [o.id]);
  // Today's values next to the ones saved when the offer was made.
  useEffect(() => {
    const fresh = (cards: TradeCard[]) => values(cards).then((vals) => cards.map((c, i) => ({ ...c, value: vals[i] ?? c.value ?? null }))).catch(() => cards);
    fresh(v.youGive).then(setYouGive); fresh(v.youGet).then(setYouGet);
  }, [o.id]);
  const b = balance(youGive, youGet, v.cashOut);
  const act = async (action: 'accept' | 'decline' | 'cancel') => {
    const verb = { accept: 'Accept', decline: 'Decline', cancel: 'Cancel' }[action];
    if (action !== 'accept' && !confirm(`${verb} this offer?`)) return;
    setBusy(true);
    try { await respond(o.id, action); toast(action === 'accept' ? 'Accepted. Arrange the swap in the messages.' : action === 'decline' ? 'Declined' : 'Offer cancelled'); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  const say = async (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    try { await sendMessage(o.id, text); setText(''); load(); } catch (x) { toast((x as Error).message); }
  };

  if (countering && other) {
    return <Composer me={me} other={other} initialGive={v.youGive} initialGet={v.youGet} initialCash={v.cashOut} counterOf={o.id}
      onClose={() => setCountering(false)} onSent={() => { setCountering(false); onClose(); }} />;
  }
  return (
    <Sheet title={`${v.sent ? 'Your offer to' : 'Offer from'} ${displayName(other)}`} class="tr-sheet wide" onClose={onClose} footer={(close) => (
      o.status !== 'open' ? <button class="btn" onClick={close}>Close</button>
        : v.sent ? <><button class="btn" disabled={busy} onClick={() => act('cancel')}>Cancel offer</button><button class="btn primary" onClick={close}>Done</button></>
        : <>
            <button class="btn" disabled={busy} onClick={() => act('decline')}>Decline</button>
            <button class="btn" disabled={busy || !other} onClick={() => setCountering(true)}>Counter</button>
            <button class="btn primary" disabled={busy} onClick={() => act('accept')}>Accept</button>
          </>
    )}>
      <div class="sheet-body tr-compose">
        <div class="tr-offer-status">
          <span class={`tr-status ${o.status}`}>{o.status === 'open' ? (v.sent ? 'Waiting on them' : 'Waiting on you') : STATUS_LABEL[o.status]}</span>
          <span class="muted">{o.parent_id ? 'Counteroffer · ' : ''}sent {ago(o.created_at)}{o.updated_at !== o.created_at ? ` · updated ${ago(o.updated_at)}` : ''}</span>
          {other && <Link class="tr-link" href={`/trade/u/${other.handle}`} onClick={onClose}>@{other.handle}</Link>}
        </div>
        <div class="tr-sides">
          <ReadSide title="You give" cards={youGive} cash={v.cashOut > 0 ? v.cashOut : 0} />
          <ReadSide title="You get" cards={youGet} cash={v.cashOut < 0 ? -v.cashOut : 0} />
        </div>
        <Balance give={b.give} get={b.get} diff={b.diff} />
        {o.status === 'accepted' && <div class="tr-accepted">Deal agreed. Use the messages to set up the swap. Nothing was moved in either collection: add or remove the cards yourselves once you’ve traded.</div>}

        <div class="tr-thread">
          <h4>Messages</h4>
          {o.message && <Bubble mine={v.sent} body={o.message} at={o.created_at} />}
          {(msgs ?? []).map((m) => <Bubble key={m.id} mine={m.from_user === me.user_id} body={m.body} at={m.created_at} />)}
          {msgs && !msgs.length && !o.message && <p class="muted">No messages yet.</p>}
          <form class="tr-say" onSubmit={say}>
            <input class="input" placeholder={`Message ${displayName(other)}`} maxLength={1000} value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
            <button class="btn primary" disabled={!text.trim()}>Send</button>
          </form>
        </div>
      </div>
    </Sheet>
  );
}

function ReadSide({ title, cards, cash }: { title: string; cards: TradeCard[]; cash: number }) {
  return (
    <section class="tr-side">
      <div class="tr-side-head"><h4>{title}</h4><span class="num">{money(sideTotal(cards) + cash)}</span></div>
      {!cards.length && !cash && <div class="tr-side-empty muted">Nothing</div>}
      {cards.map((c, i) => (
        <div class="tr-line" key={c.card_id + i}>
          <Thumb card={cardOf(c)} />
          <div class="tr-line-main">
            <div class="ellipsis"><b>{c.name}</b>{c.quantity > 1 && <span class="qty">×{c.quantity}</span>}</div>
            <div class="muted ellipsis">{[c.set_name, c.number && `#${c.number}`, c.variant === 'sealed' ? 'Sealed' : c.grader ? `${c.grader} ${c.grade}` : c.condition].filter(Boolean).join(' · ')}</div>
          </div>
          <span class="num tr-line-val">{c.value != null ? money(c.value * c.quantity) : '—'}</span>
        </div>
      ))}
      {cash > 0 && <div class="tr-line cash"><span class="tr-cash-icon">$</span><div class="tr-line-main"><b>Cash</b></div><span class="num tr-line-val">{money(cash)}</span></div>}
    </section>
  );
}

function Bubble({ mine, body, at }: { mine: boolean; body: string; at: number }) {
  return <div class={`tr-bubble ${mine ? 'mine' : ''}`}><span>{body}</span><time>{new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></div>;
}
