import { useEffect, useState } from 'preact/hooks';
import { sealedDoc, type SealedItem } from '../lib/static';
import { Link } from '../lib/router';
import { money } from '../lib/format';

/** The sealed products of one set, dearest first. Shows nothing if there are none. */
export function SetSealed({ setId }: { setId: string }) {
  const [items, setItems] = useState<SealedItem[]>([]);
  useEffect(() => {
    let live = true;
    setItems([]);
    sealedDoc().then((d) => live && setItems(d.items.filter((i) => i[3] === setId).sort((a, b) => (b[4] ?? 0) - (a[4] ?? 0)))).catch(() => {});
    return () => { live = false; };
  }, [setId]);
  if (!items.length) return null;
  return (
    <section class="section">
      <div class="section-head"><h2>Sealed</h2><span class="section-note">{items.length} products</span></div>
      <div class="list">
        {items.map((i) => (
          <Link class="row sealed-row" href={`/sealed/${i[0]}`} key={i[0]}>
            <div class="thumb sealed-thumb">{i[6] && <img src={i[6]} alt="" loading="lazy" width="48" height="48" />}</div>
            <div class="row-main"><div class="row-title ellipsis">{i[1]}</div><div class="row-sub">{i[2]}</div></div>
            <div class="row-right"><span class="num">{money(i[4])}</span></div>
          </Link>
        ))}
      </div>
    </section>
  );
}
