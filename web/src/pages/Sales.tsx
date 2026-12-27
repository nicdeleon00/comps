import { useEffect, useState } from 'preact/hooks';
import { post, invalidate } from '../lib/api';
import { Link } from '../lib/router';
import { money, signedMoney, shortDate, cardHref } from '../lib/format';
import { loadSales, saveSale, type Sale } from '../lib/sales';
import { made, received, saleTotals } from '../lib/saleMath';
import { toCsv } from '../lib/csv';
import { Empty, SkRows, GradeBadge, toast } from '../components/ui';
import { Thumb } from '../components/Thumb';
import { IconStack } from '../components/icons';
import { Header } from './shared';

/** Cards you sold: what came in and what you made. Undo puts the copies back. */
export function SalesPage() {
  const [sales, setSales] = useState<Sale[] | null>(null);
  const reload = () => loadSales().then(setSales);
  useEffect(() => { document.title = 'Sales · Comps'; reload(); }, []);
  const t = saleTotals(sales ?? []);

  const undo = async (s: Sale) => {
    if (!confirm(`Put ${s.quantity === 1 ? s.name : `${s.quantity}× ${s.name}`} back in your collection and remove this sale?`)) return;
    try {
      await post('/api/collection', { cardId: s.card_id, variant: s.variant, grader: s.grader, grade: s.grade, condition: s.condition, language: s.language, quantity: s.quantity, costBasis: s.cost });
      saveSale({ ...s, deleted: true });
      invalidate('/api/');
      toast('Back in your collection');
      reload();
    } catch (e) { toast((e as Error).message); }
  };

  const download = () => {
    const csv = toCsv(['Sold on', 'Name', 'Set', 'Number', 'Condition', 'Quantity', 'Price each', 'Fees', 'Received', 'Cost each', 'Profit'],
      (sales ?? []).map((s) => [s.sold_at, s.name, s.set_name, s.number, s.grader ? `${s.grader} ${s.grade}` : s.variant === 'sealed' ? 'Sealed' : s.condition, s.quantity, s.price, s.fees, received(s), s.cost, made(s)]));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `comps-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  };

  return (
    <div class="page">
      <Header title="Sales" actions={sales?.length ? <button class="btn" onClick={download}>Download CSV</button> : undefined}><span>Record a sale from a card in your collection: open it, then “Record a sale”.</span></Header>
      {sales === null ? <SkRows n={5} /> : !sales.length ? (
        <Empty icon={<IconStack size={26} />} title="No sales yet" action={<Link class="btn" href="/collection">Open your collection</Link>} />
      ) : (
        <>
          <div class="stat-tiles">
            <div class="stat-tile"><b class="num">{money(t.received)}</b><span>Received after fees</span></div>
            <div class="stat-tile"><b class="num">{t.knownCards ? signedMoney(t.profit) : '—'}</b><span>Profit{t.knownCards < t.cards ? ` · on ${t.knownCards} of ${t.cards} cards` : ''}</span></div>
          </div>
          <div class="list">
            {sales.map((s) => (
              <div class="row sale-row" key={s.id}>
                <Link href={cardHref(s.card_id)} class="sale-card">
                  <Thumb card={{ id: s.card_id, name: s.name, game: 'pokemon', image: s.image, set: s.set_name, number: s.number }} />
                </Link>
                <div class="row-main">
                  <div class="row-title ellipsis">{s.quantity > 1 ? `${s.quantity}× ` : ''}{s.name}</div>
                  <div class="row-sub">{[s.set_name, s.number && `#${s.number}`, shortDate(s.sold_at)].filter(Boolean).join(' · ')}</div>
                  <div class="row-meta left"><GradeBadge grader={s.grader} grade={s.grade} condition={s.condition} sealed={s.variant === 'sealed' ? 'Sealed' : null} /> <button class="link-btn" onClick={() => undo(s)}>Undo</button></div>
                </div>
                <div class="row-right"><div class="row-value">{money(received(s))}</div>{made(s) != null && <div class={`row-meta ${made(s)! >= 0 ? 'up' : 'down'}`}>{signedMoney(made(s)!)}</div>}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
