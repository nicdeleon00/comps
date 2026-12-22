// Whether price alerts can reach this person. The alert topic itself is set in the iPhone app
// (Settings -> Price alerts); the website only needs to know whether a target will be delivered.
import { useData } from '../lib/api';
import { useAccount } from './Account';

const TOPIC_RE = /^[A-Za-z0-9_-]{8,64}$/;

type Settings = { alertTopic?: string; alerts?: boolean };

/** Whether alerts can be delivered: signed in, alerts on and a valid topic. */
export function useAlertSetup() {
  const user = useAccount();
  const { data: s } = useData<Settings>('/api/settings');
  return { signedIn: Boolean(user), topic: s?.alertTopic && TOPIC_RE.test(s.alertTopic) ? s.alertTopic : null, on: s?.alerts !== false };
}
