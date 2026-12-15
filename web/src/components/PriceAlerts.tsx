// Price alerts through ntfy (docs/design/wishlist.md): the person's own alert topic, a test message,
// and an on/off switch. Stored in the synced settings as alertTopic and alerts.
import { useEffect, useState } from 'preact/hooks';
import { useData, put, invalidate } from '../lib/api';
import { Field, toast } from './ui';
import { useAccount } from './Account';
import { accountsEnabled } from '../lib/supabase';

export const TOPIC_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const TOPIC_ERROR = 'Use 8–64 letters, numbers, - or _.';
const NTFY = 'https://ntfy.sh';

/** comps- plus 16 random lowercase letters and digits. */
export function makeTopic(): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `comps-${[...bytes].map((b) => abc[b % abc.length]).join('')}`;
}

/** Sends a test message straight from the browser to ntfy. */
export async function sendTestAlert(topic: string): Promise<boolean> {
  try {
    const res = await fetch(NTFY, {
      method: 'POST', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, title: 'Comps test alert', message: 'Price alerts will arrive here when a watched card reaches its target.', priority: 3 }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

type Settings = { alertTopic?: string; alerts?: boolean };

/** Whether alerts can be delivered: signed in, alerts on and a valid topic. */
export function useAlertSetup() {
  const user = useAccount();
  const { data: s } = useData<Settings>('/api/settings');
  return { signedIn: Boolean(user), topic: s?.alertTopic && TOPIC_RE.test(s.alertTopic) ? s.alertTopic : null, on: s?.alerts !== false };
}

/** Settings → Price alerts. */
export function PriceAlertsGroup() {
  const user = useAccount();
  const { data: s, reload } = useData<Settings>('/api/settings');
  const [topic, setTopic] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s) setTopic(s.alertTopic ?? ''); }, [s?.alertTopic]);
  if (!accountsEnabled) return null;
  const valid = TOPIC_RE.test(topic);
  const saved = Boolean(s?.alertTopic) && s?.alertTopic === topic;
  const save = async (patch: Settings) => { await put('/api/settings', patch); invalidate('/api/'); reload(); };

  return (
    <section class="group" id="alerts">
      <h2>Price alerts</h2>
      <div class="group-body panel">
        {!user ? (
          <div class="g-row"><div class="g-main"><div class="g-desc">Sign in to get price alerts.</div></div></div>
        ) : (
          <div class="alerts-body">
            <ol class="alerts-steps">
              <li>Install the free ntfy app on your phone.</li>
              <li>Tap +, and subscribe to your alert topic below.</li>
            </ol>
            <Field label="Alert topic" hint={topic && !valid ? <span class="field-error">{TOPIC_ERROR}</span> : 'Anyone who knows this name can read your alerts, so keep it hard to guess.'}>
              <div class="alerts-topic">
                <input class="input mono" value={topic} spellcheck={false} autocapitalize="off" aria-invalid={Boolean(topic) && !valid}
                  onInput={(e) => setTopic((e.target as HTMLInputElement).value.trim())} aria-label="Alert topic" />
                <button class="btn" onClick={() => setTopic(makeTopic())}>Make one</button>
              </div>
            </Field>
            <div class="alerts-actions">
              <button class="btn primary" disabled={!valid || saved || busy}
                onClick={async () => { setBusy(true); try { await save({ alertTopic: topic, alerts: s?.alerts ?? true }); toast('Alert topic saved'); } catch { toast("Couldn't save. Try again when you're online."); } setBusy(false); }}>Save</button>
              <button class="btn" disabled={!valid || busy}
                onClick={async () => toast((await sendTestAlert(topic)) ? 'Test sent. Check the ntfy app.' : "Couldn't reach ntfy. Check your connection and try again.")}>Send a test alert</button>
            </div>
            {s?.alertTopic && (
              <label class="alerts-switch">
                <span>Price alerts</span>
                <span class="switch"><input type="checkbox" checked={s.alerts !== false} onChange={(e) => save({ alerts: (e.target as HTMLInputElement).checked })} /><span /></span>
              </label>
            )}
            <p class="faint alerts-note">Prices are checked 4 times a day. You'll get one message per check, listing every card that reached its target.</p>
          </div>
        )}
      </div>
    </section>
  );
}
