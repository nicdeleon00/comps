import { useEffect, useMemo, useState } from 'preact/hooks';
import { money, ago, longDate, cardApi } from '../lib/format';
import { sealedDoc, sealedSetNames, sealedHistory, type SealedDoc } from '../lib/static';
import { useData } from '../lib/api';
import { changeOver } from '../lib/sealedChange';
import type { CardDetail } from '../lib/types';
import { AreaChart, RANGES, inRange, type Pt } from '../components/Chart';
import { HoldingSheet } from '../components/HoldingSheet';
import { WatchSheet } from './CardPage';
import { IconPlus, IconStar, IconStarFill, IconPencil, IconSearch } from '../components/icons';
import { Segmented, Empty, SkRows, Delta } from '../components/ui';
import { Header } from './shared';
import { Link } from '../lib/router';

const TYPES = ['All', 'Booster Box', 'Elite Trainer Box', 'Booster Bundle', 'Booster Pack', 'Blister', 'Tin', 'Collection Box', 'Build & Battle', 'Case', 'Display'];
const ALIAS: Record<string, string> = { etb: 'Elite Trainer Box', bb: 'Booster Box' };

/** Browse sealed product (docs/design/sealed.md): market price only, never worked out from packs. */
export function SealedPage() {
  const [doc, setDoc] = useState<SealedDoc | null | undefined>(undefined);
  const [sets, setSets] = useState<Record<string, string>>({});
  const [type, setType] = useState('All');
  const [q, setQ] = useState('');
  useEffect(() => {
    let live = true;
    sealedDoc().then((d) => live && setDoc(d)).catch(() => live && setDoc(null));
    sealedSetNames().then((s) => live && setSets(s)).catch(() => {});
    return () => { live = false; };
  }, []);

  const rows = useMemo(() => {
    if (!doc) return [];
    // "surging sparks etb": words that are a type alias pick the type, the rest must be in the name or set.
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const aliasType = words.map((w) => ALIAS[w]).find(Boolean);
    const rest = words.filter((w) => !ALIAS[w]);
    return doc.items.filter((i) => {
      if (type !== 'All' && i[2] !== type) return false;
      if (aliasType && i[2] !== aliasType) return false;
      const hay = `${i[1]} ${sets[i[3]] ?? ''}`.toLowerCase();
      return rest.every((w) => hay.includes(w));
    }).sort((a, b) => (b[4] ?? -1) - (a[4] ?? -1)).slice(0, 200);
  }, [doc, sets, type, q]);

  return (
    <div class="page">
      <Header title="Sealed">{doc && <span>Updated {ago(doc.updatedAt)}</span>}</Header>
      <div class="toolbar">
        <div class="input-wrap sealed-search">
          <span class="prefix"><IconSearch size={14} /></span>
          <input class="input sm" type="search" placeholder="Search sealed: surging sparks etb" aria-label="Search sealed products" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        </div>
      </div>
      <div class="scroll-chips"><Segmented scroll label="Type" value={type} onChange={setType} options={TYPES.map((t) => ({ value: t, label: t }))} /></div>
      {doc === undefined && <SkRows n={8} />}
      {doc === null && <Empty title="Sealed prices aren't published yet">They appear after the next price refresh.</Empty>}
      {doc && !rows.length && <Empty title="No sealed products match">Try the set name and a type, like "151 booster box".</Empty>}
      {rows.length > 0 && (
        <div class="list">
          {rows.map((i) => (
            <Link class="row sealed-row" href={`/sealed/${i[0]}`} key={i[0]}>
              <div class="thumb sealed-thumb">{i[6] && <img src={i[6]} alt="" loading="lazy" width="48" height="48" />}</div>
              <div class="row-main">
                <div class="row-title ellipsis">{i[1]}</div>
                <div class="row-sub">{sets[i[3]] ?? 'Set'} · {i[2]}</div>
              </div>
              <div class="row-right">
                {i[4] != null ? <div class="row-value">{money(i[4])}</div> : <div class="row-meta">No market price</div>}
                {i[4] == null && i[5] != null && <div class="row-meta">lowest ask {money(i[5])}</div>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** One sealed product: market value, lowest ask and how old the price is. No grading, printings or conditions. */
export function SealedProductPage({ id }: { id: string }) {
  const [doc, setDoc] = useState<SealedDoc | null | undefined>(undefined);
  const [sets, setSets] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [history, setHistory] = useState<Pt[] | null>(null);
  const [range, setRange] = useState('90');
  const [scrub, setScrub] = useState<Pt | null>(null);
  const [sheet, setSheet] = useState<null | 'add' | 'watch' | { edit: string }>(null);
  // Watch and collection state come from the same place as a card page's.
  const { data: d } = useData<CardDetail>(cardApi(`tcg:${id}`));
  useEffect(() => {
    let live = true;
    setHistory(null); setScrub(null); setSheet(null);
    sealedHistory(id).then((h) => live && setHistory(h.map(([day, v]) => ({ d: day, v }))));
    return () => { live = false; };
  }, [id]);
  useEffect(() => {
    let live = true;
    setDoc(undefined);
    sealedDoc().then((d) => live && setDoc(d)).catch(() => live && setDoc(null));
    sealedSetNames().then((s) => live && setSets(s)).catch(() => {});
    return () => { live = false; };
  }, [attempt]);
  const i = doc?.items.find((x) => String(x[0]) === id);
  if (doc === undefined) return <div class="page"><SkRows n={4} /></div>;
  if (doc === null) return <div class="page"><Empty title="Couldn't load this product." action={<button class="btn" onClick={() => setAttempt(attempt + 1)}>Try again</button>} /></div>;
  if (!i) return <div class="page"><Empty title="Product not found" action={<Link class="btn" href="/sealed">Back to Sealed</Link>}>It may no longer be listed.</Empty></div>;
  const points = inRange(history ?? [], Number(range));
  const shown = scrub?.v ?? i[4];
  const rangeChange = points[0] && shown != null ? shown / points[0].v - 1 : null;
  const d7 = changeOver(history ?? [], i[4], 7, doc.updatedAt);
  const d30 = changeOver(history ?? [], i[4], 30, doc.updatedAt);
  const watched = Boolean(d?.watch.length);
  return (
    <div class="page">
      <Header title={i[1]}><span>{sets[i[3]] ?? 'Set'}</span><span class="muted">·</span><span class="badge">{i[2]}</span></Header>
      <div class="sealed-hero">
        <div class="sealed-art">{i[6] ? <img src={i[6]} alt={i[1]} width="240" height="240" /> : <span class="muted">{i[2]}</span>}</div>
        <div>
          <div class="muted">{scrub ? longDate(scrub.d) : 'Market value · Sealed'}</div>
          <div class="price-big num">{shown != null ? money(shown) : 'No market price'}</div>
          <div class="price-deltas">
            {scrub ? <Delta value={rangeChange} pill /> : <>
              {d7 != null && <><Delta value={d7} pill /><span class="muted">7 days</span></>}
              {d30 != null && <><Delta value={d30} /><span class="muted">30 days</span></>}
            </>}
          </div>
          <div class="muted num">{i[5] != null && <>lowest ask {money(i[5])} · </>}updated {ago(doc.updatedAt)}</div>
          {i[4] == null && <p class="muted ms-note">Not counted in collection value: we never work a price out from packs.</p>}
          <p class="muted ms-note">Price source: TCGplayer market price.</p>
          {d && (
            <div class="aside-actions sealed-actions">
              <button class="btn primary" onClick={() => setSheet('add')}><IconPlus size={17} />Add to collection</button>
              <button class={`btn icon ${watched ? 'watching' : ''}`} onClick={() => setSheet('watch')} aria-label={watched ? 'Watching' : 'Watch'} title={watched ? 'Watching' : 'Watch'}>
                {watched ? <IconStarFill size={18} /> : <IconStar size={18} />}
              </button>
            </div>
          )}
        </div>
      </div>
      <div class="chart-block">
        <div class="toolbar chart-tools"><span class="spacer" /><Segmented value={range} options={[...RANGES]} onChange={setRange} label="Range" /></div>
        {points.length > 1
          ? <AreaChart points={points} onScrub={setScrub} label={`${i[1]} price history`} />
          : history && <div class="chart-empty muted">The chart fills in as daily prices are saved. Check back in a few days.</div>}
      </div>
      {d && d.holdings.length > 0 && (
        <section class="section">
          <div class="section-head"><h2>In your collection</h2></div>
          {d.holdings.map((h) => (
            <button type="button" class="row holding-mini" key={h.id} onClick={() => setSheet({ edit: h.id })}>
              <div class="row-main left"><div class="row-text">{h.quantity} × {money(h.value)}</div>
                {h.costBasis != null && <div class="row-sub">Paid {money(h.costBasis * h.quantity)}</div>}</div>
              <div class="row-right"><div class="row-value">{money(h.total)}</div></div>
              <IconPencil size={16} class="muted" />
            </button>
          ))}
        </section>
      )}
      {sheet === 'add' && <HoldingSheet cardId={`tcg:${id}`} onClose={() => setSheet(null)} />}
      {sheet === 'watch' && d && <WatchSheet d={d} variant="sealed" onClose={() => setSheet(null)} />}
      {sheet && typeof sheet === 'object' && d && <HoldingSheet cardId={`tcg:${id}`} holding={d.holdings.find((h) => h.id === sheet.edit)} onClose={() => setSheet(null)} />}
    </div>
  );
}
