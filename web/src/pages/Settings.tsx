import { useEffect, useState } from 'preact/hooks';
import { useData, put, invalidate } from '../lib/api';
import { Link } from '../lib/router';
import { Field, MoneyInput, Segmented, toast } from '../components/ui';
import { Header } from './shared';
import { AccountPanel } from '../components/Account';

type S = Record<string, any>;

const REPO = (import.meta.env.VITE_REPO as string | undefined) ?? '';

function Group({ id, title, note, children }: { id?: string; title: string; note?: string; children: preact.ComponentChildren }) {
  return (
    <section class="group" id={id}>
      <h2>{title}</h2>
      {note && <p class="section-note set-note">{note}</p>}
      <div class="group-body panel">{children}</div>
    </section>
  );
}

function About() {
  return (
    <Group title="About and data sources">
      <div class="g-row">
        <div class="g-main"><div class="g-title">Prices</div><div class="g-desc">Prices from the <a href="https://openapi.tcgtracking.com/" target="_blank" rel="noopener noreferrer">Open TCG API</a> (TCGplayer market prices). Card images belong to their owners.</div></div>
      </div>
    </Group>
  );
}

export function SettingsPage() {
  useEffect(() => {
    if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
  }, []);
  const { data: s, reload } = useData<S>('/api/settings');
  const [g, setG] = useState<S>({});
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('comps.theme') ?? 'system'; } catch { return 'system'; } });
  useEffect(() => { if (s) setG({ gradingFee: s.gradingFee, gradingShipping: s.gradingShipping, sellFeePct: s.sellFeePct, sellFixed: s.sellFixed }); }, [s]);
  const applyTheme = (t: string) => {
    setTheme(t);
    try { t === 'system' ? localStorage.removeItem('comps.theme') : localStorage.setItem('comps.theme', t); } catch {}
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  };
  const save = async () => {
    try { await put('/api/settings', g); invalidate('/api/'); reload(); toast('Saved'); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div class="page settings">
      <Header title="Settings" />
      <Group id="account" title="Account and sync" note="Your collection, watchlist and settings stay in step on every device.">
        <AccountPanel />
      </Group>

      <Group id="grading" title="Collection and CSV">
        <div class="g-row">
          <div class="g-main"><div class="g-title">Import and export CSV</div><div class="g-desc">Open Collection, then More, then Import.</div></div>
          <Link class="btn sm" href="/collection">Open Collection</Link>
        </div>
        <div class="g-grid">
          <Field label="Grading fee per card"><MoneyInput value={g.gradingFee ?? ''} onValue={(x) => setG({ ...g, gradingFee: x })} /></Field>
          <Field label="Shipping & insurance per card"><MoneyInput value={g.gradingShipping ?? ''} onValue={(x) => setG({ ...g, gradingShipping: x })} /></Field>
          <Field label="Selling fee (%)"><input class="input num" inputMode="decimal" value={g.sellFeePct ?? ''} onInput={(e) => setG({ ...g, sellFeePct: (e.target as HTMLInputElement).value })} /></Field>
          <Field label="Fixed fee per sale"><MoneyInput value={g.sellFixed ?? ''} onValue={(x) => setG({ ...g, sellFixed: x })} /></Field>
        </div>
        <div class="g-foot"><button class="btn primary sm" onClick={save}>Save costs</button></div>
      </Group>


      {REPO && (
        <Group id="app" title="iPhone app" note="Scan cards and carry your collection. Sign in with the same account and everything stays in step.">
          <div class="g-row">
            <div class="g-main"><div class="g-title">Comps for iPhone</div><div class="g-desc">Install it with AltStore, SideStore or Sideloadly.</div></div>
            <a class="btn primary sm" href={`https://github.com/${REPO}/releases/download/ios-latest/Comps.ipa`}>Download app</a>
          </div>
          <div class="g-row">
            <div class="g-main"><div class="g-title">AltStore source</div><div class="g-desc">Add it once and the app updates itself.</div></div>
            <a class="btn sm" href={`https://github.com/${REPO}/releases/download/ios-latest/altstore-source.json`} target="_blank" rel="noopener noreferrer">Open source file</a>
          </div>
        </Group>
      )}

      <Group title="Appearance">
        <div class="g-row">
          <div class="g-main"><div class="g-title">Theme</div></div>
          <Segmented value={theme} onChange={applyTheme} label="Theme" options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        </div>
      </Group>

      <About />
    </div>
  );
}
