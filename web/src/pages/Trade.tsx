import { useState } from 'preact/hooks';
import { Link, usePageLocation, setQuery } from '../lib/router';
import { accountsEnabled, currentUser } from '../lib/supabase';
import { myProfile, saveProfile, offers as loadOffers, waitingOn, type Trader, type Offer } from '../lib/trade';
import { useAccount } from '../components/Account';
import { Segmented, Empty, SkRows, Field, toast } from '../components/ui';
import { IconTrade } from '../components/icons';
import { Header } from './shared';
import { useReload, useAsync, Avatar } from './tradeShared';
import { TradersTab } from './TradeTraders';
import { MyListTab } from './TradeMyList';
import { OffersTab } from './TradeOffers';

type Tab = 'traders' | 'list' | 'offers';

export function TradePage() {
  const user = useAccount();
  const reload = useReload();
  const { query } = usePageLocation();
  const tab = (query.get('tab') as Tab) || 'traders';
  const profile = useAsync(() => (user ? myProfile() : Promise.resolve(null)), [user?.id, reload]);
  const offerList = useAsync(() => (user && profile.data ? loadOffers() : Promise.resolve([] as Offer[])), [user?.id, profile.data?.user_id, reload]);
  const [editing, setEditing] = useState(false);
  const waiting = user ? waitingOn(offerList.data ?? [], user.id).length : 0;

  if (!accountsEnabled) return <div class="page"><Header title="Trade" /><Empty icon={<IconTrade size={26} />} title="Trading needs accounts">Accounts aren’t available yet. Check back soon.</Empty></div>;
  if (!user) {
    return (
      <div class="page">
        <Header title="Trade"><span>Trade cards with other collectors.</span></Header>
        <Empty icon={<IconTrade size={26} />} title="Sign in to trade" action={<Link class="btn primary" href="/settings#account">Sign in</Link>}>
          Trading uses your account, the same one as the iPhone app. Your collection stays private unless you choose to share it.
        </Empty>
      </div>
    );
  }
  if (profile.loading && profile.data === undefined) return <div class="page"><Header title="Trade" /><SkRows n={5} /></div>;
  if (profile.error && !profile.data) {
    return <div class="page"><Header title="Trade" /><Empty icon={<IconTrade size={26} />} title="Trading isn't available">
      {/relation|does not exist|schema cache/i.test(profile.error) ? 'Trading isn’t available yet. Check back soon.' : profile.error}
    </Empty></div>;
  }
  if (!profile.data || editing) {
    return <div class="page"><ProfileForm existing={profile.data ?? null} onDone={() => setEditing(false)} /></div>;
  }

  const me = profile.data;
  return (
    <div class="page">
      <Header title="Trade" actions={<><Link class="btn" href="/collectors">Collectors</Link><button class="btn" onClick={() => setEditing(true)}><Avatar t={me} size={22} />@{me.handle}</button></>}>
        <span>Trade cards with other collectors. Offer cards and cash, counter, and agree on a deal.</span>
      </Header>
      <div class="toolbar">
        <Segmented value={tab} label="Trade" onChange={(v) => setQuery({ tab: v === 'traders' ? null : v })}
          options={[{ value: 'traders', label: 'Traders' }, { value: 'list', label: 'My list' }, { value: 'offers', label: 'Offers', count: waiting || undefined }]} />
      </div>
      {tab === 'traders' && <TradersTab me={me} reload={reload} />}
      {tab === 'list' && <MyListTab me={me} reload={reload} />}
      {tab === 'offers' && <OffersTab me={me} list={offerList.data} loading={offerList.loading} />}
    </div>
  );
}


function ProfileForm({ existing, onDone }: { existing: Trader | null; onDone: () => void }) {
  const user = currentUser();
  const [handle, setHandle] = useState(existing?.handle ?? (user?.email.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20));
  const [name, setName] = useState(existing?.name ?? '');
  const [area, setArea] = useState(existing?.area ?? '');
  const [bio, setBio] = useState(existing?.bio ?? '');
  const [share, setShare] = useState(existing?.share_collection ?? false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const valid = /^[a-z0-9_]{3,20}$/.test(handle);
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!valid) { setErr('Usernames are 3–20 lowercase letters, numbers or _.'); return; }
    setBusy(true); setErr('');
    try { await saveProfile({ handle, name, area, bio, share_collection: share }, Boolean(existing)); toast(existing ? 'Profile saved' : 'You’re set up to trade'); onDone(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      <Header title={existing ? 'Your trading profile' : 'Start trading'}>
        <span>{existing ? 'What other collectors see.' : 'Pick a username other collectors will see. You can change everything later.'}</span>
      </Header>
      <form class="panel tr-form" onSubmit={submit}>
        <Field label="Username" hint="3–20 lowercase letters, numbers or _">
          <div class="input-wrap"><span class="prefix">@</span><input class="input" value={handle} autoCapitalize="none" autoComplete="off" spellcheck={false} maxLength={20}
            onInput={(e) => setHandle((e.target as HTMLInputElement).value.toLowerCase().replace(/[^a-z0-9_]/g, ''))} /></div>
        </Field>
        <Field label="Name (optional)"><input class="input" value={name} maxLength={40} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Area (optional)" hint="A city is enough, so people nearby can meet up"><input class="input" value={area} maxLength={40} placeholder="Springfield" onInput={(e) => setArea((e.target as HTMLInputElement).value)} /></Field>
        <Field label="About (optional)"><textarea class="input" rows={2} value={bio} maxLength={200} placeholder="What you collect, how you like to trade" onInput={(e) => setBio((e.target as HTMLTextAreaElement).value)} /></Field>
        <label class="tr-share">
          <span>
            <b>Share my collection</b>
            <span class="muted">Other traders can see the cards in your collection (never what you paid or your notes) and ask for any of them.</span>
          </span>
          <span class="switch"><input type="checkbox" checked={share} onChange={(e) => setShare((e.target as HTMLInputElement).checked)} /><span /></span>
        </label>
        {err && <div class="tr-err">{err}</div>}
        <div class="tr-form-actions">
          {existing && <button type="button" class="btn" onClick={onDone}>Cancel</button>}
          <button class="btn primary" disabled={busy || !valid}>{busy ? 'Saving…' : existing ? 'Save' : 'Start trading'}</button>
        </div>
      </form>
    </>
  );
}
