import { useEffect } from 'preact/hooks';
import { useData } from '../lib/api';
import { money, longDate } from '../lib/format';
import type { Holding } from '../lib/types';
import { Empty, SkRows } from '../components/ui';
import { Header } from './shared';

/** Your whole collection as a plain table to print or save as PDF, for insurance or your records. */
export function ReportPage() {
  const { data } = useData<{ items: Holding[] }>('/api/collection?days=30&binder=all');
  useEffect(() => { document.title = 'Collection report · Comps'; }, []);
  const items = [...(data?.items ?? [])].sort((a, b) => (b.total ?? 0) - (a.total ?? 0));
  const total = items.reduce((n, h) => n + (h.total ?? 0), 0);
  const unpriced = items.filter((h) => h.total == null).length;
  return (
    <div class="page report">
      <Header title="Collection report" actions={items.length ? <button class="btn primary" onClick={() => print()}>Print or save as PDF</button> : undefined}>
        <span>{longDate(new Date().toISOString().slice(0, 10))} · {items.reduce((n, h) => n + h.quantity, 0).toLocaleString()} cards · {money(total)} at market prices{unpriced ? ` · ${unpriced} without a price not counted` : ''}</span>
      </Header>
      {!data ? <SkRows n={6} /> : !items.length ? <Empty title="Your collection is empty" /> : (
        <table class="report-table">
          <thead><tr><th>Card</th><th>Condition</th><th>Qty</th><th>Each</th><th>Total</th></tr></thead>
          <tbody>
            {items.map((h) => (
              <tr key={h.id}>
                <td>{h.name}<small>{[h.setName, h.number && `#${h.number}`].filter(Boolean).join(' · ')}</small></td>
                <td>{h.sealedType ? 'Sealed' : h.grader ? `${h.grader} ${h.grade}` : h.condition}</td>
                <td class="num">{h.quantity}</td>
                <td class="num">{money(h.value)}</td>
                <td class="num">{money(h.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
