import { useEffect, useState } from 'preact/hooks';
import { Link } from '../lib/router';
import { get } from '../lib/api';
import { myShare, startSharing, newLink, stopSharing, updateShare, shareUrl, type ShareSettings } from '../lib/share';
import { myProfile } from '../lib/trade';
import type { Holding } from '../lib/types';
import { useAccount } from './Account';
import { Sheet, Field, toast, SkRows } from './ui';
import { Thumb } from './Thumb';
import { IconSearch } from './icons';

/** Your share link: make it, copy it, choose what it shows, hide cards, start over or stop. */
export function ShareSheet({ onClose }: { onClose: () => void }) {
  const user = useAccount();
  const [share, setShare] = useState<ShareSettings | null | undefined>(undefined);
  const [trader, setTrader] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [hiding, setHiding] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) { setShare(null); return; }
    myShare().then((s) => { setShare(s); setTitle(s?.title ?? ''); }).catch((e) => { setError((e as Error).message); setShare(null); });
    myProfile().then((p) => setTrader(Boolean(p))).catch(() => {});
  }, [user?.id]);

  const run = async (fn: () => Promise<ShareSettings | null | void>, done?: string) => {
    setBusy(true); setError('');
    try {
      const next = await fn();
      if (next !== undefined) setShare(next);
      if (done) toast(done);
    } catch (e) {
      setError(/relation|does not exist|schema cache|function/i.test((e as Error).message) ? 'Sharing isn’t available yet. Check back soon.' : (e as Error).message);
    } finally { setBusy(false); }
  };
  const set = (patch: Partial<ShareSettings>) => {
    if (!share) return;
    const next = { ...share, ...patch };
    setShare(next);
    updateShare(share.token, patch).catch((e) => toast((e as Error).message));
  };
  const url = share ? shareUrl(share.token) : '';
  const copy = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); } };
  const send = async () => {
    try { await navigator.share({ title: 'My Pokémon collection', url }); } catch { /* closed */ }
  };

  if (hiding && share) {
    return <HidePicker hidden={new Set(share.hidden)} onClose={() => setHiding(false)} onDone={(ids) => { set({ hidden: [...ids] }); toast(ids.size ? `${ids.size} card${ids.size === 1 ? '' : 's'} hidden from your link` : 'Every card is shown'); }} />;
  }

  return (
    <Sheet title="Share your collection" class="tr-sheet" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close}>Done</button>}>
      <div class="sheet-body share-sheet">
        {!user ? (
          <>
            <p class="muted">Sign in first: the link shows the cards saved to your account, so it stays up to date as you scan.</p>
            <Link class="btn primary" href="/settings#account" onClick={onClose}>Sign in</Link>
          </>
        ) : share === undefined ? <SkRows n={3} /> : !share ? (
          <>
            <p>Make a private link to your collection. Anyone you send it to can see and search your cards, without an account.</p>
            <ul class="share-points muted">
              <li>They never see what you paid, your notes or your email.</li>
              <li>You choose whether values and your trade list show, and can hide cards.</li>
              <li>Stop sharing or make a new link at any time; the old link stops working at once.</li>
              <li>Want other collectors to find you? Turn on “Show me in Collectors” once your link is made.</li>
            </ul>
            {error && <div class="tr-err">{error}</div>}
            <button class="btn primary" disabled={busy} onClick={() => run(startSharing, 'Link ready')}>{busy ? 'Making your link…' : 'Make my link'}</button>
          </>
        ) : (
          <>
            <div class="share-link">
              <input class="input" readOnly value={url} onFocus={(e) => (e.target as HTMLInputElement).select()} aria-label="Your link" />
              <button class="btn primary" onClick={copy}>Copy</button>
              {'share' in navigator && <button class="btn" onClick={send}>Send…</button>}
            </div>
            <p class="muted share-note">Opened {share.views.toLocaleString()} time{share.views === 1 ? '' : 's'}. It shows the cards in your account, and keeps up as you add more.</p>

            <Field label="Name on the page (optional)" hint="Shown at the top instead of your trading name">
              <input class="input" maxLength={60} value={title} placeholder="My Pokémon collection" onInput={(e) => setTitle((e.target as HTMLInputElement).value)}
                onBlur={() => title !== (share.title ?? '') && set({ title: title.trim() || null })} />
            </Field>
            <label class="tr-share">
              <span><b>Show values</b><span class="muted">Today’s market prices, and your own value on cards that have one.</span></span>
              <span class="switch"><input type="checkbox" checked={share.show_values} onChange={(e) => set({ show_values: (e.target as HTMLInputElement).checked })} /><span /></span>
            </label>
            {trader && (
              <label class="tr-share">
                <span><b>Show my trade list</b><span class="muted">Your “For trade” and “Wants” lists, so they can make you an offer.</span></span>
                <span class="switch"><input type="checkbox" checked={share.show_trade} onChange={(e) => set({ show_trade: (e.target as HTMLInputElement).checked })} /><span /></span>
              </label>
            )}
            <label class="tr-share">
              <span><b>Show me in Collectors</b><span class="muted">{!trader && !title.trim()
                ? 'Add a name on the page first, so people know whose collection it is.'
                : 'Anyone can find your link in Collectors, search for you by name, and look through your cards.'}</span></span>
              <span class="switch"><input type="checkbox" checked={share.listed} disabled={!share.listed && !trader && !title.trim()}
                onChange={(e) => set({ listed: (e.target as HTMLInputElement).checked })} /><span /></span>
            </label>
            <div class="tr-share">
              <span><b>Hidden cards</b><span class="muted">{share.hidden.length ? `${share.hidden.length} card${share.hidden.length === 1 ? '' : 's'} left out of your link.` : 'Every card in your collection is shown.'}</span></span>
              <button class="btn sm" onClick={() => setHiding(true)}>Choose</button>
            </div>
            {error && <div class="tr-err">{error}</div>}
            <div class="share-danger">
              <button class="btn sm" disabled={busy} onClick={() => confirm('Make a new link? The old link stops working right away.') && run(newLink, 'New link ready')}>New link</button>
              <button class="btn sm danger-text" disabled={busy} onClick={() => confirm('Stop sharing? Your link stops working right away.') && run(async () => { await stopSharing(); return null; }, 'Sharing stopped')}>Stop sharing</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Pick the cards to leave out of your link. */
function HidePicker({ hidden, onClose, onDone }: { hidden: Set<string>; onClose: () => void; onDone: (ids: Set<string>) => void }) {
  const [items, setItems] = useState<Holding[] | null>(null);
  const [picked, setPicked] = useState(new Set(hidden));
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(300);
  useEffect(() => { get<{ items: Holding[] }>('/api/collection?days=30').then((r) => setItems(r.items)).catch(() => setItems([])); }, []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (items ?? []).filter((h) => words.every((w) => `${h.name} ${h.setName ?? ''} ${h.number ?? ''}`.toLowerCase().includes(w)))
    .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)) || (b.total ?? 0) - (a.total ?? 0));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <Sheet title="Cards to hide from your link" class="tr-sheet" onClose={onClose} footer={(close) => (
      <>
        <span class="muted tr-picked">{picked.size} hidden</span>
        <button class="btn" onClick={close}>Cancel</button>
        <button class="btn primary" onClick={() => { onDone(picked); close(); }}>Save</button>
      </>
    )}>
      <div class="sheet-body">
        <div class="input-wrap tr-search wide"><span class="prefix"><IconSearch size={14} /></span>
          <input class="input sm" type="search" placeholder="Search your cards" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        {!items && <SkRows n={4} />}
        <div class="hide-list">
          {list.slice(0, shown).map((h) => (
            <label class="row hide-row" key={h.id}>
              <Thumb card={{ id: h.cardId, name: h.name, game: h.game, image: h.imageUrl, set: h.setName, number: h.number }} />
              <div class="row-main"><div class="row-title"><span class="t">{h.name}</span></div><div class="row-sub">{h.setName}{h.number ? ` · #${h.number}` : ''}</div></div>
              <input type="checkbox" checked={picked.has(h.id)} onChange={() => toggle(h.id)} aria-label={`Hide ${h.name}`} />
            </label>
          ))}
        </div>
        {list.length > shown && <div class="tr-more"><button class="btn" onClick={() => setShown((n) => n + 300)}>Show more</button></div>}
      </div>
    </Sheet>
  );
}
