// Price alerts after each refresh (docs/design/wishlist.md): one ntfy message per person, listing the
// watched cards that got to or under their target. The job reads people's alerts only through the
// database function due_price_alerts() (service role) and records what it sent with mark_price_alerts().
// It never sees user ids, and the run log gets counts only.

export const TOPIC_RE = /^[A-Za-z0-9_-]{8,64}$/;
export const CAPS = { perRun: 500, linesPerMessage: 5 };

const money = (n) => `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`;

/** Every printing's raw (Near Mint) market price from this refresh: { "tcg:1|holofoil": 12.5 }. */
export function currentPrices(db) {
  const out = {};
  for (const r of db.all(`SELECT card_id, variant, raw FROM valuations WHERE raw > 0 AND card_id LIKE 'tcg:%'`)) out[`${r.card_id}|${r.variant}`] = r.raw;
  for (const r of db.all('SELECT id, market FROM sealed WHERE market > 0')) out[`tcg:${r.id}|sealed`] = r.market;
  return out;
}

/** "Umbreon VMAX 215/203 · $1,980 (target $2,000)", plus " · Jumbo" for oversized cards. */
export function alertLine(card, price, target) {
  const number = card?.number ? ` ${card.number}${card.printed_total ? `/${card.printed_total}` : ''}` : '';
  const jumbo = /\bjumbo\b/i.test(card?.set_name ?? '') ? ' · Jumbo' : '';
  return `${card?.name ?? 'A watched card'}${number}${jumbo} · ${money(price)} (target ${money(target)})`;
}

/** The rows from due_price_alerts() grouped into one message per topic. */
export function buildMessages(rows, cardsById, { site = '' } = {}) {
  const byTopic = new Map();
  for (const r of rows) {
    if (!TOPIC_RE.test(r.topic ?? '')) continue; // user-written settings: check again here
    if (!byTopic.has(r.topic)) byTopic.set(r.topic, []);
    byTopic.get(r.topic).push(r);
  }
  const out = [];
  for (const [topic, list] of byTopic) {
    list.sort((a, b) => a.price / a.target - b.price / b.target);
    const lines = list.slice(0, CAPS.linesPerMessage).map((r) => alertLine(cardsById.get(r.card_key.split('|')[0]), Number(r.price), Number(r.target)));
    if (list.length > CAPS.linesPerMessage) lines.push(`+${list.length - CAPS.linesPerMessage} more`);
    out.push({
      topic,
      keys: list.map((r) => r.card_key),
      // No tags (ntfy turns them into emoji) and default priority.
      body: { topic, title: `${list.length} card${list.length === 1 ? '' : 's'} reached your target`, message: lines.join('\n'), priority: 3, ...(site ? { click: `${site.replace(/\/$/, '')}/watchlist` } : {}) },
    });
  }
  return out;
}

/**
 * The whole step: due alerts → messages → ntfy → mark as sent. Returns { sent, cards } for the log.
 * At most CAPS.perRun messages, and it stops at the first ntfy 429.
 */
export async function runPriceAlerts(db, { supabaseUrl, serviceKey, site = '', ntfy = 'https://ntfy.sh', fetchImpl = fetch } = {}) {
  if (!supabaseUrl || !serviceKey) return { skipped: true, sent: 0, cards: 0 };
  const rpc = async (fn, args) => {
    const res = await fetchImpl(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!res.ok) throw new Error(`${fn} answered ${res.status}`);
    return res.json();
  };
  const rows = await rpc('due_price_alerts', { p_prices: currentPrices(db) });
  if (!Array.isArray(rows) || !rows.length) return { sent: 0, cards: 0 };
  const ids = [...new Set(rows.map((r) => String(r.card_key).split('|')[0]))];
  const cards = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const c of db.all(`SELECT id, name, number, printed_total, set_name FROM cards WHERE id IN (${part.map(() => '?').join(',')})`, ...part)) cards.set(c.id, c);
    for (const c of db.all(`SELECT 'tcg:' || id AS id, name FROM sealed WHERE 'tcg:' || id IN (${part.map(() => '?').join(',')})`, ...part)) cards.set(c.id, c);
  }
  let sent = 0;
  let count = 0;
  for (const m of buildMessages(rows, cards, { site }).slice(0, CAPS.perRun)) {
    let res;
    try {
      res = await fetchImpl(ntfy, { method: 'POST', signal: AbortSignal.timeout(15000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m.body) });
    } catch { continue; }
    if (res.status === 429) break; // ntfy's limit: the rest go next run (nothing was marked)
    if (!res.ok) continue;
    await rpc('mark_price_alerts', { p_topic: m.topic, p_keys: m.keys });
    sent++;
    count += m.keys.length;
  }
  return { sent, cards: count };
}
