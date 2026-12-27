import { useEffect, useMemo, useState } from 'preact/hooks';
import { useData, put, del, invalidate } from '../lib/api';
import { getHero, setHero, Link, goBack } from '../lib/router';
import { money, pct, multiple, signedMoney, cardApi, cardHref, GRADE_LABEL, longDate, shortDate, ago, isJumbo } from '../lib/format';
import { gradeEV } from '../lib/grading';
import type { Card, CardDetail, Grades, VariantDetail } from '../lib/types';
import { TiltCard } from '../components/Thumb';
import { AreaChart, type Pt } from '../components/Chart';
import { Delta, Segmented, Counter, GradeBadge, Sheet, Field, MoneyInput, toast, Empty, JumboBadge } from '../components/ui';
import { HoldingSheet } from '../components/HoldingSheet';
import { dealReason } from '../components/Rows';
import { IconExternal, IconPlus, IconStar, IconStarFill, IconPencil, IconBack, IconChevron } from '../components/icons';
import { ListingRow } from '../components/Marketplace';
import { useAlertSetup } from '../components/PriceAlerts';
import { useListings } from '../lib/marketplace';
import { whoOwns, type Owner } from '../lib/trade';
import { accountsEnabled, currentUser } from '../lib/supabase';
import { SealedProductPage } from './Sealed';
import { doubtfulFrom, confidenceFacts } from '../lib/priceDoubt';

const RANGES = [
  { value: '30', label: '1M' },
  { value: '90', label: '3M' },
  { value: '180', label: '6M' },
  { value: '365', label: '1Y' },
  { value: '0', label: 'All' },
];
const LADDER: (keyof Grades | 'raw')[] = ['raw', 'g7', 'g8', 'g9', 'g95', 'psa10', 'bgs10', 'cgc10', 'sgc10'];

function Ladder({ v }: { v: VariantDetail }) {
  const rows = LADDER.map((k) => ({ k, value: k === 'raw' ? v.price : v.grades?.[k] ?? null })).filter((r) => r.value != null) as { k: string; value: number }[];
  if (rows.length < 2) return null;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <div class="ladder-chart">
      {rows.map((r, i) => (
        <div class="lrow enter" style={{ '--i': i }} title={`${GRADE_LABEL[r.k]}: ${money(r.value)}`}>
          <span class="lname">{GRADE_LABEL[r.k]}</span>
          <span class="lbar"><i style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} class={r.k === 'raw' ? 'raw' : ''} /></span>
          <span class="lval num">{money(r.value)}</span>
          <span class="lmul num muted">{r.k === 'raw' || !v.price ? '' : multiple(r.value / v.price)}</span>
        </div>
      ))}
    </div>
  );
}

const CONDITION_ROWS = [['NM', 'Near Mint'], ['LP', 'Lightly Played'], ['MP', 'Moderately Played'], ['HP', 'Heavily Played'], ['DMG', 'Damaged']] as const;

/** Real prices by condition (docs/design/conditions.md): only when a played-condition price exists; never worked out from Near Mint. */
function ConditionPrices({ v }: { v: VariantDetail }) {
  const cond = v.cond ?? {};
  if (!['LP', 'MP', 'HP', 'DMG'].some((k) => Number(cond[k]) > 0)) return null;
  const rows = CONDITION_ROWS.map(([k, name]) => ({ k, name, value: k === 'NM' ? v.price ?? null : Number(cond[k]) > 0 ? Number(cond[k]) : null }));
  const max = Math.max(...rows.map((r) => r.value ?? 0));
  return (
    <section class="section">
      <div class="section-head"><h2>Price by condition</h2><span class="section-note">TCGplayer{v.condAt ? ` · ${ago(v.condAt)}` : ''}</span></div>
      <div class="ladder-chart cond-chart">
        {rows.map((r, i) => (
          <div class="lrow enter" style={{ '--i': i }} aria-label={`${r.name}, ${r.value != null ? money(r.value) : 'no price'}`}>
            <span class="lname" title={r.name}><span class="cond-long">{r.name}</span><span class="cond-short">{r.k}</span></span>
            <span class="lbar">{r.value != null && <i style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} class={r.k === 'NM' ? 'raw' : ''} />}</span>
            <span class={`lval num${r.value == null ? ' faint' : ''}`}>{r.value != null ? money(r.value) : 'No price'}</span>
            <span class="lmul num muted">{r.k !== 'NM' && r.value != null && v.price ? pct(r.value / v.price - 1, { digits: 0 }) : ''}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** When this printing's newest price was taken (ms), for "updated 2 hr ago". */
const newest = (v: VariantDetail) => Math.max(0, ...v.sources.map((s) => s.updatedAt || 0)) || null;

// Plain names for each source's numbers, in reading order (docs/design/audit-card-page.md).
const METRIC_LABELS: Record<string, [string, string][]> = {
  tcgplayer: [['market', 'Market'], ['low', 'Lowest ask'], ['directLow', 'Lowest Direct ask'], ['mid', 'Middle ask'], ['high', 'Highest ask']],
  cardmarket: [['trend', 'Trend'], ['avgSell', 'Average sale'], ['avg1', '1-day average'], ['avg7', '7-day average'], ['avg30', '30-day average'], ['low', 'Lowest ask (any condition)']],
  ppt: [...LADDER.filter((k) => k !== 'raw').map((k) => [k, GRADE_LABEL[k]] as [string, string]), ['volume', 'Sales a year']],
};

// Numbers a source sends about itself rather than about the card: when a source has no entry above,
// these used to fall through and get printed as prices. `fetchedAt` is a millisecond timestamp, so
// the Sources panel read "fetched at $1,797,393,576,558" — a price nobody is asking, for a card
// worth $55. Keys we don't recognise are still shown, because a new price is worth seeing; a
// timestamp or a yes/no never is.
const NOT_A_PRICE = /^(found|asOf|.*At)$/;

/** [label, key, value] for a source's numbers: known sources use plain names; others keep a tidied key. */
function sourceMetrics(source: string, metrics: Record<string, unknown>): [string, string, unknown][] {
  const known = METRIC_LABELS[source];
  if (known) return known.filter(([k]) => typeof metrics[k] === 'number').map(([k, label]) => [label, k, metrics[k]]);
  return Object.entries(metrics).filter(([k, x]) => typeof x === 'number' && Number.isFinite(x) && !NOT_A_PRICE.test(k))
    .map(([k, x]) => [GRADE_LABEL[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase(), k, x]);
}

function GradingCalc({ d, v }: { d: CardDetail; v: VariantDetail }) {
  const [buy, setBuy] = useState(String(v.price ?? ''));
  const [fee, setFee] = useState(String(d.costs.fee));
  const [ship, setShip] = useState(String(d.costs.shipping));
  const [p10, setP10] = useState(d.rates.p10);
  const [p9, setP9] = useState(d.rates.p9);
  const [p8, setP8] = useState(d.rates.p8);
  useEffect(() => { setBuy(String(v.price ?? '')); }, [v.variant]);
  const ev = useMemo(() => gradeEV(Number(buy) || 0, v.grades ?? {}, { ...d.costs, fee: Number(fee) || 0, shipping: Number(ship) || 0 }, { p10, p9, p8 }), [buy, fee, ship, p10, p9, p8, v]);
  if (!v.grades?.psa10) return null;
  const custom = d.rates.custom;
  const dirty = p10 !== d.rates.p10 || p9 !== d.rates.p9 || p8 !== d.rates.p8;
  const save = async () => {
    await put(`${cardApi(d.card.id)}/gem-rates`, { p10, p9, p8 });
    invalidate('/api/');
    toast('Gem rates saved for this card');
  };
  const reset = async () => {
    await del(`${cardApi(d.card.id)}/gem-rates`);
    invalidate('/api/');
    toast('Back to era defaults');
  };
  const slider = (label: string, val: number, set: (n: number) => void, max = 1) => (
    <label class="slider">
      <span class="sl-top"><span>{label}</span><b class="num">{Math.round(val * 100)}%</b></span>
      <input type="range" min={0} max={max} step={0.01} value={val} style={{ '--p': `${(val / max) * 100}%` }} onInput={(e) => set(Number((e.target as HTMLInputElement).value))} />
    </label>
  );
  return (
    <section class="section">
      <div class="section-head"><h2>Should you grade it?</h2></div>
      <p class="section-note">
        {custom ? 'Using your saved gem rates for this card.' : `Starting from ${d.rates.era} era gem rates — adjust if you know the population report.`}
      </p>
      <div class="calc panel">
        <div class="calc-inputs">
          <div class="calc-row3">
            <Field label="You pay"><MoneyInput value={buy} onValue={setBuy} /></Field>
            <Field label="Grading fee"><MoneyInput value={fee} onValue={setFee} /></Field>
            <Field label="Shipping & ins."><MoneyInput value={ship} onValue={setShip} /></Field>
          </div>
          {slider('Chance of a 10', p10, (n) => { setP10(n); if (n + p9 + p8 > 1) setP9(Math.max(0, 1 - n - p8)); })}
          {slider('Chance of a 9', p9, (n) => setP9(Math.min(n, 1 - p10)), 1)}
          {slider('Chance of an 8', p8, (n) => setP8(Math.min(n, 1 - p10 - p9)), 1)}
          <div class="calc-actions">
            {dirty && <button class="btn sm primary" onClick={save}>Save for this card</button>}
            {custom && !dirty && <button class="btn sm" onClick={reset}>Reset to era defaults</button>}
            <span class="calc-note">Selling fees {(d.costs.sellFeePct * 100).toFixed(2)}% + {money(d.costs.sellFixed)} · <Link href="/settings#grading" class="link">change</Link></span>
          </div>
        </div>
        {ev && (
          <div class="calc-out">
            <div class="kpi">
              <span>Expected profit</span>
              <b class={ev.profit >= 0 ? 'up' : 'down'}><Counter value={ev.profit} format={signedMoney} /></b>
              <small>{pct(ev.roi, { digits: 0 })} return on {money(ev.cost)}</small>
            </div>
            <div class="kpi-grid">
              <div><span>Break-even</span><b>{ev.breakEven == null ? 'Never' : ev.breakEven <= 0.005 ? 'Any grade' : `${Math.round(ev.breakEven * 100)}% 10s`}</b></div>
              <div><span>If it's a 10</span><b class={ev.if10 >= 0 ? 'up' : 'down'}>{signedMoney(ev.if10)}</b></div>
            </div>
            <table class="outcomes">
              <thead><tr><th>Grade</th><th>Chance</th><th>Sells for</th><th>Profit</th></tr></thead>
              <tbody>
                {ev.outcomes.map((o) => (
                  <tr><td>{o.grade}</td><td class="num">{Math.round(o.p * 100)}%</td><td class="num">{money(o.value)}</td><td class={`num ${o.net - ev.cost >= 0 ? 'up' : 'down'}`}>{signedMoney(o.net - ev.cost)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

/** Copies of this card for sale on Facebook Marketplace (found by people running the Comps extension). */
function MarketplaceListings({ cardId }: { cardId: string }) {
  const { items } = useListings(cardId);
  const live = (items ?? []).filter((l) => l.status === 'active' || l.status === 'pending').sort((a, b) => a.price - b.price);
  if (!live.length) return null;
  return (
    <section class="section">
      <div class="section-head"><h2>For sale on Facebook Marketplace</h2><span class="section-note">{live.length} listing{live.length === 1 ? '' : 's'}</span></div>
      <div class="mp-list compact">{live.map((l) => <ListingRow l={l} compact />)}</div>
    </section>
  );
}

export function WatchSheet({ d, variant, onClose }: { d: CardDetail; variant: string; onClose: () => void }) {
  const cur = d.watch.find((w) => w.variant === variant);
  const [target, setTarget] = useState(cur?.target != null ? String(cur.target) : '');
  const [alert, setAlert] = useState<boolean>(cur ? Boolean(cur.alert) : true);
  const alerts = useAlertSetup();
  const price = d.variants.find((x) => x.variant === variant)?.price ?? null;
  const save = async (close: () => void) => {
    try {
      await put('/api/watchlist', { cardId: d.card.id, variant, target: target || null, alert: Boolean(target) && alert && alerts.signedIn });
      invalidate('/api/');
      toast(cur ? 'Watchlist updated' : 'Added to watchlist');
      close();
    } catch {
      toast("Couldn't save. Try again when you're online.");
    }
  };
  return (
    <Sheet title={cur ? 'Watching' : 'Watch this card'} onClose={onClose}
      footer={(close) => (
        <>
          {cur && <button class="btn danger push-left" onClick={async () => { await del(`/api/watchlist/${encodeURIComponent(d.card.id)}?variant=${variant}`); invalidate('/api/'); toast('Stopped watching'); close(); }}>Stop watching</button>}
          <button class="btn" onClick={close}>Cancel</button>
          <button class="btn primary" onClick={() => save(close)}>Save</button>
        </>
      )}>
      <div class="sheet-body">
        <p class="note sheet-intro">{d.sealed ? 'Set a target to be told when the price gets there.' : 'Watched cards are checked for live listings first. Set a target to be told when the price gets there.'}</p>
        <Field label="Target price (optional)" hint={price != null ? `Today: ${money(price)} market, raw · Near Mint` : 'No market price yet'}>
          <MoneyInput value={target} onValue={setTarget} placeholder="" />
        </Field>
        {target && (
          <>
            <label class={`watch-alert${alerts.signedIn ? '' : ' off'}`}>
              <span>Alert me when it's at or under this price</span>
              <span class="switch"><input type="checkbox" checked={alerts.signedIn && alert} disabled={!alerts.signedIn} onChange={(e) => setAlert((e.target as HTMLInputElement).checked)} /><span /></span>
            </label>
            {!alerts.signedIn
              ? <p class="faint watch-hint">Sign in to get alerts. <Link href="/settings#account">Sign in</Link></p>
              : !alerts.topic && alert && <p class="faint watch-hint"><Link href="/settings#alerts">Set up alerts in Settings</Link></p>}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** "Also a Jumbo card · $16.20 →" on a regular card; "Regular size: Charizard EX · XY Promos · $4.10 →" on a Jumbo. */
/**
 * Who else already has this one.
 *
 * The moment this is for is a shop: you are holding a card and want to know whether the person you
 * collect with already has it, before you buy it again. It only knows about collectors who turned
 * sharing on, and it keeps quiet rather than showing an empty heading when nobody has.
 */
function AlsoOwnedBy({ cardId }: { cardId: string }) {
  const [owners, setOwners] = useState<Owner[] | null>(null);

  useEffect(() => {
    setOwners(null);
    if (!accountsEnabled || !currentUser()) return;
    let live = true;
    whoOwns(cardId).then((rows) => live && setOwners(rows)).catch(() => live && setOwners([]));
    return () => { live = false; };
  }, [cardId]);

  if (!owners?.length) return null;
  return (
    <section class="section">
      <div class="section-head"><h2>Already in their collection</h2></div>
      {owners.map((o) => (
        <Link href={`/trade/u/${encodeURIComponent(o.handle)}`} class="row owner-row" key={o.user_id}>
          <div class="row-main">
            <div class="row-title"><span class="t">{o.name || `@${o.handle}`}</span></div>
            <div class="row-sub">has {o.quantity === 1 ? 'one' : o.quantity}</div>
          </div>
          <IconChevron size={16} class="muted" />
        </Link>
      ))}
    </section>
  );
}

function SizeLink({ other, jumbo }: { other: Card; jumbo: boolean }) {
  const price = other.price != null ? money(other.price) : null;
  return (
    <Link href={cardHref(other.id)} class="row-meta size-link">
      {jumbo
        ? <><span class="ellipsis">Regular size: {other.name}{other.set ? ` · ${other.set}` : ''}</span>{price && <span class="num"> · {price}</span>}&nbsp;→</>
        : <><span class="ellipsis">Also a Jumbo card</span>{price && <span class="num"> · {price}</span>}&nbsp;→</>}
    </Link>
  );
}

export function CardPage({ id, panel = false }: { id: string; panel?: boolean }) {
  const { data: d, error } = useData<CardDetail>(cardApi(id));
  // The same card in the other size (regular <-> Jumbo). Errors just hide the line.
  const { data: size } = useData<{ other: Card | null }>(`${cardApi(id)}/size`);
  const [variant, setVariant] = useState<string | null>(null);
  const [series, setSeries] = useState<'raw' | 'g9' | 'psa10'>('raw');
  const [range, setRange] = useState('90');
  const [scrub, setScrub] = useState<Pt | null>(null);
  const [sheet, setSheet] = useState<null | 'add' | 'watch' | { edit: string }>(null);
  const hero = getHero() === id;
  useEffect(() => () => setHero(null), []);

  const v = d ? d.variants.find((x) => x.variant === variant) ?? d.variants[0] : null;
  const points: Pt[] = useMemo(() => {
    if (!d || !v) return [];
    const idx = series === 'raw' ? 1 : series === 'g9' ? 2 : 3;
    const all = (d.history[v.variant] ?? []).filter((r) => r[idx] != null).map((r) => ({ d: r[0], v: r[idx] as number }));
    const n = Number(range);
    if (!n) return all;
    const cutoff = new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
    return all.filter((p) => p.d >= cutoff);
  }, [d, v?.variant, series, range]);

  if (error) return <div class="page"><Empty title="Card not found">It may have dropped out of the catalog.</Empty></div>;

  // A sealed product opened by its card link (from Collection or Watchlist) gets the sealed page.
  if (d?.sealed) return <SealedProductPage id={d.card.id.slice(4)} />;

  const c = d?.card ?? null;
  const jumbo = isJumbo(c?.set);
  const current = v ? (series === 'raw' ? v.price : series === 'g9' ? v.grades?.g9 : v.grades?.psa10) ?? null : null;
  const first = points[0]?.v;
  const shown = scrub?.v ?? current;
  const rangeChange = first && shown ? shown / first - 1 : null;
  const usual = d && v ? doubtfulFrom((d.history[v.variant] ?? []).filter((r) => r[1] != null).map((r) => ({ d: r[0], v: r[1] as number })), v.price, new Date().toISOString().slice(0, 10)) : null;
  const watched = d && v ? d.watch.some((w) => w.variant === v.variant) : false;
  const seriesOpts = [{ value: 'raw' as const, label: 'Raw' }];
  if (v?.grades?.g9) seriesOpts.push({ value: 'g9' as any, label: 'PSA 9' });
  if (v?.grades?.psa10) seriesOpts.push({ value: 'psa10' as any, label: 'PSA 10' });

  return (
    <div class={`page card-page ${panel ? 'in-panel' : ''}`}>
      {!panel && <button class="btn sm card-back" onClick={() => goBack('/')}><IconBack size={16} />Back</button>}
      <div class="card-layout">
        <aside class="card-aside">
          {c ? <TiltCard card={c} hero={hero} /> : <div class="sk sk-art" />}
          {d && (
            <div class="aside-actions">
              <button class="btn primary" onClick={() => setSheet('add')}><IconPlus size={17} />Add to collection</button>
              <button class={`btn icon ${watched ? 'watching' : ''}`} onClick={() => setSheet('watch')} aria-label={watched ? 'Watching' : 'Watch'} title={watched ? 'Watching' : 'Watch'}>
                {watched ? <IconStarFill size={18} /> : <IconStar size={18} />}
              </button>
            </div>
          )}
          {d && (
            <nav class="ext-links">
              {d.links.ebay && <a href={d.links.ebay} target="_blank" rel="noopener noreferrer">eBay listings<IconExternal size={14} /></a>}
              {d.links.ebaySold && <a href={d.links.ebaySold} target="_blank" rel="noopener noreferrer">eBay sold<IconExternal size={14} /></a>}
              {d.links.ebayGraded && <a href={d.links.ebayGraded} target="_blank" rel="noopener noreferrer">Graded on eBay<IconExternal size={14} /></a>}
              {d.links.tcgplayer && <a href={d.links.tcgplayer} target="_blank" rel="noopener noreferrer">TCGplayer<IconExternal size={14} /></a>}
              {d.links.scryfall && <a href={d.links.scryfall} target="_blank" rel="noopener noreferrer">Scryfall<IconExternal size={14} /></a>}
            </nav>
          )}
        </aside>

        <div class="card-main">
          {c ? (
            <div class="title-block fade">
              <div class="eyebrow">{c.series ?? d?.set?.series ?? 'Pokémon'}{c.year ? ` · ${c.year}` : ''}{c.rarity ? ` · ${c.rarity}` : ''}</div>
              <h1>{c.name}{jumbo && <> <JumboBadge set={c.set} /></>}</h1>
              <div class="muted">
                {d?.set ? <Link href={`/sets/${d.set.id}`} class="link">{c.set}</Link> : c.set}
                {c.number ? ` · ${c.total ? `${c.number}/${c.total}` : `#${c.number}`}` : ''}
                {jumbo && d?.ext?.origin ? ` · from ${d.ext.origin}` : ''}
              </div>
            </div>
          ) : (
            <div class="title-block sk-title"><div class="sk" /><div class="sk" /><div class="sk" /></div>
          )}

          {d && d.variants.length > 1 && (
            <div class="printing-pick">
              <Segmented value={v!.variant} scroll label="Printing" onChange={(x) => { setVariant(x); setSeries('raw'); }}
                options={d.variants.map((x) => ({ value: x.variant, label: x.label || 'Standard' }))} />
            </div>
          )}

          {v && (
            <div class="price-block">
              <div class="price-label">{scrub ? longDate(scrub.d) : series === 'raw' ? 'Market value, raw · Near Mint' : series === 'g9' ? 'PSA 9 value' : 'PSA 10 value'}</div>
              <div class="price-big"><Counter value={shown} /></div>
              <div class="price-deltas">
                {scrub ? <Delta value={rangeChange} pill /> : <>
                  <Delta value={series === 'raw' ? v.change7d : rangeChange} pill /><span class="muted">{series === 'raw' ? (v.change7dSince ? `since ${shortDate(v.change7dSince)}` : '7 days') : 'in range'}</span>
                  {series === 'raw' && v.change30d != null && <><Delta value={v.change30d} /><span class="muted">{v.change30dSince ? `since ${shortDate(v.change30dSince)}` : '30 days'}</span></>}
                </>}
              </div>
              {series === 'raw' && !scrub && usual != null && <p class="price-doubt" role="note">This price moved much further than usual: it was around {money(usual)}. Check recent sales before buying or selling on it.</p>}
              {/* Four facts on one line, on a 390 px screen. As one string it broke wherever the
                  width ran out — "updated" on one line and "13 hr ago" on the next. Each fact is
                  its own box now, so the line wraps between them and every fact stays whole. */}
              {series === 'raw' && (
                <div class="price-meta facts">
                  {[
                    ...confidenceFacts(v.confidence, v.sources.length, usual != null && !scrub),
                    ...(v.priceLow ? [`lowest ask ${money(v.priceLow)}`] : []),
                    ...(newest(v) ? [`updated ${ago(newest(v))}`] : []),
                  ].map((fact) => <span key={fact}>{fact}</span>)}
                </div>
              )}
              {size?.other && <SizeLink other={size.other} jumbo={jumbo} />}
            </div>
          )}

          {v && (
            <div class="chart-block">
              <div class="toolbar chart-tools">
                {seriesOpts.length > 1 && <Segmented value={series} options={seriesOpts} onChange={(x) => setSeries(x as any)} label="Series" />}
                <span class="spacer" />
                <Segmented value={range} options={RANGES} onChange={setRange} label="Range" />
              </div>
              {points.length > 1
                ? <AreaChart points={points} onScrub={setScrub} label={`${c?.name} ${series} price history`} />
                : <div class="chart-empty muted">History builds up from the first refresh. Check back in a few days.</div>}
            </div>
          )}

          {v && <ConditionPrices v={v} key={v.variant} />}

          {d && d.signals.length > 0 && (
            <section class="section">
              <div class="section-head"><h2>Why it's flagged</h2></div>
              {d.signals.map((s) => (
                <div class="signal-row">
                  <span class="badge accent">{s.kindLabel}</span>
                  <div class="row-main"><div class="row-text">{dealReason(s)}</div>
                    <div class="row-meta left">{money(s.price)} vs {money(s.value)} · score {s.score}{s.data?.grading ? ` · grade it: ${signedMoney(s.data.grading.profit)} EV` : ''}</div></div>
                  {s.data?.url && <a class="btn sm" href={s.data.url} target="_blank" rel="noopener noreferrer">View<IconExternal size={13} /></a>}
                </div>
              ))}
            </section>
          )}

          {v && v.grades ? (
            <section class="section">
              <div class="section-head"><h2>Price by grade</h2>{v.volume != null && <span class="section-note">{v.volume} sales / yr</span>}</div>
              <Ladder v={v} />
            </section>
          ) : jumbo && v ? (
            <p class="note">No graded prices for Jumbo cards.</p>
          ) : null}

          {/* Jumbo cards: no grading advice or listings (graded prices and listing filters are built for regular-size cards). */}
          {d && v && v.grades?.psa10 && !jumbo && <GradingCalc d={d} v={v} key={v.variant} />}

          {d && d.listings.length > 0 && !jumbo && (
            <section class="section">
              <div class="section-head"><h2>Live listings</h2><span class="section-note">eBay · checked {ago(d.listings[0].fetchedAt)}</span></div>
              {d.listings.map((l) => {
                const fair = l.grader ? null : v?.price;
                return (
                  <a class="row listing-row" href={l.url} target="_blank" rel="noopener noreferrer">
                    <div class="row-main">
                      <div class="row-title"><span class="t plain">{l.title}</span></div>
                      <div class="row-sub">{l.seller}{l.feedback != null ? ` · ${l.feedback}%` : ''}{l.shipping ? ` · ${money(l.shipping)} ship` : ' · free ship'}</div>
                    </div>
                    <GradeBadge grader={l.grader} grade={l.grade} />
                    <div class="row-right"><div class="row-value">{money(l.total)}</div>{fair ? <div class="row-meta">{pct(l.total / fair - 1, { digits: 0 })} vs market</div> : null}</div>
                  </a>
                );
              })}
            </section>
          )}

          {d && !jumbo && <MarketplaceListings cardId={d.card.id} />}

          {d && d.holdings.length > 0 && (
            <section class="section">
              <div class="section-head"><h2>In your collection</h2></div>
              {d.holdings.map((h) => (
                <button type="button" class="row holding-mini" onClick={() => setSheet({ edit: h.id })}>
                  <GradeBadge grader={h.grader} grade={h.grade} condition={h.condition} sealed={h.sealedType} />
                  <div class="row-main left"><div class="row-text">{h.language === 'zh' && <span class="lang-pill lead">Chinese</span>}{h.quantity} × {money(h.value)}</div>
                    <div class="row-sub">{h.costBasis != null ? <>Paid {money(h.costBasis * h.quantity)}{h.value != null && <> · Profit <span class={h.value >= h.costBasis ? 'up' : 'down'}>{signedMoney((h.value - h.costBasis) * h.quantity)}{h.costBasis > 0 ? ` (${pct(h.value / h.costBasis - 1, { digits: Math.abs(h.value / h.costBasis - 1) >= 0.1 ? 0 : 1 })})` : ''}</span></>}</> : <span class="accent-text">Add what you paid</span>}{h.acquiredAt ? ` · ${longDate(h.acquiredAt)}` : ''}</div></div>
                  <div class="row-right"><div class="row-value">{money(h.total)}</div></div>
                  <IconPencil size={16} class="muted" />
                </button>
              ))}
            </section>
          )}

          {d && <AlsoOwnedBy cardId={d.card.id} />}

          {v && v.sources.length > 0 && (
            <section class="section">
              <div class="section-head"><h2>Sources</h2></div>
              <div class="sources">
                {v.sources.map((s) => (
                  <div class="source">
                    <div class="src-name">{s.label}{s.linked && <span class="muted"> · matched {Math.round((s.linkConfidence ?? 0) * 100)}%</span>}</div>
                    {s.updatedAt ? <div class="src-when muted">updated {ago(s.updatedAt)}</div> : null}
                    <div class="src-metrics">
                      {sourceMetrics(s.source, s.metrics).map(([label, k, x]) => (
                        <span><i>{label}</i>{k === 'volume' ? x : s.currency === 'EUR' ? `€${Number(x).toFixed(2)}` : money(x as number)}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {sheet === 'add' && d && <HoldingSheet cardId={d.card.id} onClose={() => setSheet(null)} />}
      {sheet === 'watch' && d && v && <WatchSheet d={d} variant={v.variant} onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && d && <HoldingSheet cardId={d.card.id} holding={d.holdings.find((h) => h.id === sheet.edit)} onClose={() => setSheet(null)} />}
    </div>
  );
}
