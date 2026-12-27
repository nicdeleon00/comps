import { useEffect, useState } from 'preact/hooks';
import { useData, get } from '../lib/api';
import { usePageLocation, setQuery } from '../lib/router';
import type { Deal } from '../lib/types';
import { Segmented, Empty, SkRows, Sheet } from '../components/ui';
import { DealRow, DealLead } from '../components/Rows';
import { IconTag, IconFilter } from '../components/icons';
import { Header, PokemonFilters, DealsTabs } from './shared';
import { MarketplaceFinds } from '../components/Marketplace';

type Res = { items: Deal[]; total: number; counts: Record<string, number> };

const KINDS = [
  { value: 'all', label: 'All' },
  { value: 'listing', label: 'Live listings' },
  { value: 'dip', label: 'Dips' },
  { value: 'ask', label: 'Low asks' },
];

/**
 * A kind with nothing in it is not a filter, it's a dead end: tapping it shows an empty page and
 * leaves you wondering what you broke. So a kind only appears once there is something under it.
 *
 * Both of the quiet ones come back by themselves. Dips need ten days of history from the price
 * source, so they return once that much has built up. Live listings need eBay credentials, so they
 * return the day those are set. Keep the one you are already looking at, whatever it holds, or the
 * bar would shuffle under your finger as the page loads.
 */
function kindOptions(counts: Record<string, number>, all: number, current: string) {
  return KINDS
    .filter((k) => k.value === 'all' || k.value === current || counts[k.value] > 0)
    .map((k) => ({ ...k, count: k.value === 'all' ? all || undefined : counts[k.value] }));
}

const SORTS = [
  { value: 'score', label: 'Best score' },
  { value: 'upside', label: 'Most upside ($)' },
  { value: 'discount', label: 'Deepest discount' },
  { value: 'price', label: 'Lowest price' },
];

/**
 * Ordered by discount, the list reads as bands rather than one long ribbon of near-identical rows,
 * so you can see where the real finds stop. Only there: in any other order the discounts don't
 * descend, and the headings would flip back and forth down the page saying nothing.
 */
const BANDS = [
  { at: 0.4, label: '40% and more under' },
  { at: 0.3, label: '30 to 40% under' },
  { at: 0.2, label: '20 to 30% under' },
  { at: 0, label: 'Under 20%' },
];
// Banded on the rounded figure the row shows, not the raw one: 39.8% prints as −40%, and a row
// marked −40% sitting under "30 to 40% under" reads as a bug.
function band(d: Deal) {
  const shown = Math.round(d.discount * 100) / 100;
  return BANDS.find((b) => shown >= b.at) ?? BANDS[BANDS.length - 1];
}

export function DealsPage() {
  const { query } = usePageLocation();
  const kind = query.get('kind') ?? 'all';
  const series = query.get('series') ?? 'all';
  const rarity = query.get('rarity') ?? '';
  const sort = query.get('sort') ?? 'score';
  const max = query.get('max') ?? '';
  const params = new URLSearchParams({ limit: '40', sort });
  const mp = kind === 'marketplace';
  if (kind !== 'all' && !mp) params.set('kind', kind);
  if (series !== 'all') params.set('series', series);
  if (rarity) params.set('rarity', rarity);
  if (max) params.set('max', max);
  const url = `/api/deals?${params}`;
  const { data, loading } = useData<Res>(url);
  const [more, setMore] = useState<Deal[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [maxDraft, setMaxDraft] = useState(max);
  const [filtering, setFiltering] = useState(false);
  useEffect(() => setMore([]), [url]);
  useEffect(() => {
    const t = setTimeout(() => maxDraft !== max && setQuery({ max: maxDraft }), 400);
    return () => clearTimeout(t);
  }, [maxDraft]);

  const items = [...(data?.items ?? []), ...more];
  const counts = data?.counts ?? {};
  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  // Everything that isn't the deal type, which has its own place in the bar.
  const narrowed = [series !== 'all', Boolean(rarity), Boolean(max)].filter(Boolean).length;
  const grouped = sort === 'discount';
  // The best one gets the room; the rest are the list.
  const lead = items[0];
  const rest = items.slice(1);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const r = await get<Res>(`${url}&offset=${items.length}`);
      setMore((m) => [...m, ...r.items]);
    } finally { setLoadingMore(false); }
  };

  let seen = '';
  return (
    <div class="page">
      <Header title="Deals">
        {/* "Selling for" claimed these were sold prices. Every deal on the page is a price somebody
            is asking, from a listing nobody here has seen. */}
        <span>{mp ? 'Facebook Marketplace listings priced under what the card is worth.' : 'Cards listed below what they’re worth. Every price here is an asking price, not a sale.'}</span>
      </Header>

      <DealsTabs value={mp ? 'marketplace' : 'undervalued'} />
      {mp ? <MarketplaceFinds /> : <>
      {/* One bar, not five. What the list is on the left, what narrows it behind Filters, and the
          order beside them: Collection and Sets both keep their order in the bar, and it is not a
          filter — it changes nothing about which deals are here, only which you read first. */}
      <div class="toolbar deal-bar">
        <Segmented value={kind} scroll label="Deal type" onChange={(v) => setQuery({ kind: v })}
          options={kindOptions(counts, all, kind)} />
        <span class="spacer" />
        <select class="select" value={sort} onChange={(e) => setQuery({ sort: (e.target as HTMLSelectElement).value })} aria-label="Sort">
          {SORTS.map((o) => <option value={o.value}>{o.label}</option>)}
        </select>
        <button class={`btn sm filter-btn${narrowed ? ' on' : ''}`} onClick={() => setFiltering(true)}>
          <IconFilter size={15} />Filters{narrowed > 0 && <span class="count">{narrowed}</span>}
        </button>
      </div>

      {loading && !data && <SkRows n={8} />}
      {data && !items.length && (
        <Empty icon={<IconTag size={26} />} title="Nothing under value here">
          {kind === 'listing'
            ? 'No live listings under value right now. They’re checked every few hours.'
            : 'Try another filter. Deals are worked out again after every price refresh.'}
        </Empty>
      )}
      <div class={loading && data ? 'refetching' : ''}>
        {lead && <DealLead d={lead} />}
        {rest.map((d, i) => {
          const b = grouped ? band(d) : null;
          const head = b && b.label !== seen ? ((seen = b.label), b.label) : null;
          return (
            <>
              {head && <h3 class="deal-band">{head}</h3>}
              <DealRow d={d} i={i} key={d.id} />
            </>
          );
        })}
      </div>
      {data && items.length < data.total && (
        <div class="list-more">
          <button class="btn" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : `Show more (${data.total - items.length})`}</button>
        </div>
      )}

      {filtering && (
        <Sheet title="Filters" onClose={() => setFiltering(false)} footer={(close) => (
          <>
            <button class="btn" onClick={() => { setMaxDraft(''); setQuery({ series: null, rarity: null, max: null }); }}>Clear</button>
            <button class="btn primary" onClick={close}>Done</button>
          </>
        )}>
          <div class="sheet-body deal-filters">
            <label class="field"><span>Era</span>
              <PokemonFilters series={series} rarity={rarity} onSeries={(v) => setQuery({ series: v })} onRarity={(v) => setQuery({ rarity: v })} />
            </label>
            <label class="field"><span>Most you'd pay</span>
              <div class="input-wrap">
                <span class="prefix">$</span>
                <input class="input num" inputMode="decimal" placeholder="Any price" value={maxDraft}
                  onInput={(e) => setMaxDraft((e.target as HTMLInputElement).value.replace(/[^0-9.]/g, ''))} aria-label="Maximum price" />
              </div>
            </label>
          </div>
        </Sheet>
      )}
      </>}
    </div>
  );
}
