import { useEffect, useMemo, useState } from 'preact/hooks';
import { money, ago } from '../lib/format';
import { sealedDoc, sealedSetNames, type SealedDoc } from '../lib/static';
import { Segmented, Empty, SkRows } from '../components/ui';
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
        <input class="input" type="search" placeholder="Search sealed: surging sparks etb" aria-label="Search sealed products" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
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
                {i[4] != null ? <span class="num">{money(i[4])}</span> : <span class="muted">No market price</span>}
                {i[4] == null && i[5] != null && <div class="row-sub">lowest ask {money(i[5])}</div>}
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
  return (
    <div class="page">
      <Header title={i[1]}><span>{sets[i[3]] ?? 'Set'}</span><span class="faint">·</span><span class="badge">{i[2]}</span></Header>
      <div class="sealed-hero">
        <div class="sealed-art">{i[6] ? <img src={i[6]} alt={i[1]} width="240" height="240" /> : <span class="muted">{i[2]}</span>}</div>
        <div>
          <div class="muted">Market value · Sealed</div>
          <div class="price-big num">{i[4] != null ? money(i[4]) : 'No market price'}</div>
          <div class="muted num">{i[5] != null && <>lowest ask {money(i[5])} · </>}updated {ago(doc.updatedAt)}</div>
          {i[4] == null && <p class="muted ms-note">Not counted in collection value: we never work a price out from packs.</p>}
          <p class="muted ms-note">Price source: TCGplayer market price.</p>
        </div>
      </div>
    </div>
  );
}
