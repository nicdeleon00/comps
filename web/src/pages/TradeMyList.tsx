import { useEffect, useState } from 'preact/hooks';
import { get } from '../lib/api';
import { money } from '../lib/format';
import type { Holding } from '../lib/types';
import { saveProfile, listOf, addToList, removeFromList, values, type Trader, type TradeCard } from '../lib/trade';
import { openPalette } from '../components/Palette';
import { Segmented, Empty, SkRows, Sheet, toast } from '../components/ui';
import { IconTrade, IconPlus, IconSearch, IconStack } from '../components/icons';
import { useAsync, CardTile, fromCatalog, fromHolding } from './tradeShared';

/** The cards you have up for trade, and the ones you want.
 *
 * Split out of Trade.tsx, which had grown to 791 lines. The code is unchanged.
 */

export function MyListTab({ me, reload }: { me: Trader; reload: number }) {
  const [kind, setKind] = useState<'have' | 'want'>('have');
  const list = useAsync(() => listOf(me.user_id), [reload]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const rows = (list.data ?? []).filter((c) => c.kind === kind);
  const counts = { have: (list.data ?? []).filter((c) => c.kind === 'have').length, want: (list.data ?? []).filter((c) => c.kind === 'want').length };
  const [vals, setVals] = useState<Map<string, number | null>>(new Map());
  useEffect(() => {
    const need = (list.data ?? []).filter((c) => !vals.has(c.id));
    if (!need.length) return;
    values(need).then((v) => setVals((m) => { const n = new Map(m); need.forEach((c, i) => n.set(c.id, v[i])); return n; })).catch(() => {});
  }, [list.data]);
  const total = rows.reduce((n, c) => n + (vals.get(c.id) ?? 0) * c.quantity, 0);

  const addAny = () => openPalette({
    placeholder: kind === 'have' ? 'Add a card you have for trade' : 'Add a card you want',
    onPick: async (c) => { try { await addToList(kind, [fromCatalog(c)]); toast(`Added ${c.name}`); } catch (e) { toast((e as Error).message); } },
  });
  const listEverything = async () => {
    const res = await get<{ items: Holding[] }>('/api/collection?days=30');
    const listed = new Set((list.data ?? []).filter((c) => c.kind === 'have' && c.holding_id).map((c) => c.holding_id));
    const fresh = res.items.filter((h) => !listed.has(h.id)).map(fromHolding);
    if (!fresh.length) { toast('Every card in your collection is already listed'); return; }
    if (!confirm(`List all ${fresh.length} cards from your collection for trade? You can remove any of them later.`)) return;
    setBusy(true);
    try { await addToList('have', fresh); toast(`Listed ${fresh.length} cards`); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const share = async (on: boolean) => {
    try { await saveProfile({ ...me, name: me.name ?? '', area: me.area ?? '', bio: me.bio ?? '', share_collection: on }, true); toast(on ? 'Collection shared with traders' : 'Collection hidden'); }
    catch (e) { toast((e as Error).message); }
  };

  return (
    <>
      <label class="panel tr-share tr-share-panel">
        <span>
          <b>Share my whole collection</b>
          <span class="muted">{me.share_collection ? 'Traders can see every card in your collection and ask for any of them. Never what you paid or your notes.' : 'Off: traders only see the cards on this list. Turn it on so they can browse everything you have.'}</span>
        </span>
        <span class="switch"><input type="checkbox" checked={me.share_collection} onChange={(e) => share((e.target as HTMLInputElement).checked)} /><span /></span>
      </label>

      <div class="toolbar gap-top-lg">
        <Segmented value={kind} label="List" onChange={setKind} options={[{ value: 'have', label: 'For trade', count: counts.have }, { value: 'want', label: 'Wanted', count: counts.want }]} />
        <span class="spacer" />
        {kind === 'have'
          ? <button class="btn primary" onClick={() => setPicking(true)}><IconStack size={16} />Add from my collection</button>
          : <button class="btn primary" onClick={addAny}><IconPlus size={16} />Add a card</button>}
      </div>
      <p class="section-note">
        {kind === 'have'
          ? <>Only cards you've scanned in can go up for trade, so nobody offers for a card you don't have. {rows.length > 0 && <b class="num">Worth {money(total)}.</b>}</>
          : 'Cards you’re looking for. Traders who have them show up under Good matches, and they see you want them.'}
      </p>

      {list.loading && !list.data && <SkRows n={4} />}
      {list.data && !rows.length && (
        <Empty icon={<IconTrade size={26} />} title={kind === 'have' ? 'Nothing listed for trade yet' : 'No wants yet'}
          action={kind === 'have' ? <div class="tr-empty-actions"><button class="btn primary" onClick={() => setPicking(true)}>Add from my collection</button><button class="btn" disabled={busy} onClick={listEverything}>List my whole collection</button></div> : <button class="btn primary" onClick={addAny}>Add a card</button>}>
          {kind === 'have' ? 'Scan a card into your collection and it can go up for trade here.' : 'Add the cards you’re hunting for.'}
        </Empty>
      )}
      <div class="tr-grid">
        {rows.map((c) => (
          <CardTile key={c.id} c={{ ...c, value: vals.get(c.id) ?? null }}
            onRemove={async () => { try { await removeFromList([c.id]); } catch (e) { toast((e as Error).message); } }} />
        ))}
      </div>
      {kind === 'have' && rows.length > 0 && (
        <div class="tr-list-foot">
          <button class="btn sm" disabled={busy} onClick={listEverything}>List my whole collection</button>
          <button class="btn sm" onClick={async () => { if (confirm(`Take all ${rows.length} cards off your trade list?`)) await removeFromList(rows.map((r) => r.id)); }}>Clear the list</button>
        </div>
      )}
      {picking && <CollectionPicker title="Add from your collection" hide={new Set((list.data ?? []).filter((c) => c.kind === 'have' && c.holding_id).map((c) => c.holding_id!))}
        onClose={() => setPicking(false)} onDone={async (cards) => { if (cards.length) { await addToList('have', cards); toast(`Added ${cards.length} card${cards.length === 1 ? '' : 's'}`); } }} />}
    </>
  );
}

/** Choose cards from your own collection (search, tap to pick). */
export function CollectionPicker({ title, hide, onClose, onDone, initial = [] }: { title: string; hide?: Set<string>; initial?: TradeCard[]; onClose: () => void; onDone: (cards: TradeCard[]) => void | Promise<void> }) {
  const res = useAsync(() => get<{ items: Holding[] }>('/api/collection?days=30'), []);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set(initial.map((c) => c.holding_id!).filter(Boolean)));
  const [shown, setShown] = useState(300);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const items = (res.data?.items ?? []).filter((h) => !hide?.has(h.id)).filter((h) => words.every((w) => `${h.name} ${h.setName ?? ''} ${h.number ?? ''}`.toLowerCase().includes(w)))
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Sheet title={title} class="tr-sheet" onClose={onClose} footer={(close) => (
      <>
        <span class="muted tr-picked">{picked.size} picked</span>
        <button class="btn" onClick={close}>Cancel</button>
        <button class="btn primary" disabled={!picked.size} onClick={async () => { await onDone((res.data?.items ?? []).filter((h) => picked.has(h.id)).map(fromHolding)); close(); }}>Add {picked.size || ''}</button>
      </>
    )}>
      <div class="sheet-body">
        <div class="input-wrap tr-search wide"><span class="prefix"><IconSearch size={14} /></span>
          <input class="input sm" type="search" placeholder="Search your cards" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        {res.loading && !res.data && <SkRows n={4} />}
        {res.data && !items.length && <p class="note gap-top">{res.data.items.length ? 'No cards match.' : 'Your collection is empty. Scan a card in and it shows up here.'}</p>}
        <div class="tr-grid compact">
          {items.slice(0, shown).map((h) => <CardTile key={h.id} c={fromHolding(h)} picked={picked.has(h.id)} onPick={() => toggle(h.id)} />)}
        </div>
        {items.length > shown && <div class="tr-more"><button class="btn" onClick={() => setShown((n) => n + 300)}>Show more ({items.length - shown} left)</button></div>}
        {res.data && items.length > 1 && <div class="tr-more"><button class="btn sm" onClick={() => setPicked(new Set(items.map((h) => h.id)))}>Pick all {items.length}</button></div>}
      </div>
    </Sheet>
  );
}
