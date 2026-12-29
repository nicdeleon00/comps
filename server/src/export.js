// Static export: writes the API's answers as JSON files so the website and the
// iPhone app can run from plain static hosting (GitHub Pages) with no server.
//
//   data/status.json, market.json, deals.json, spreads.json, sets.json
//   data/sets/<groupId>.json      every card in a set, priced
//   data/cards/<shard>.json       full card detail (history, grading, signals) for cards worth ≥ $1
//   data/index.json               compact catalog for search, scanning and pricing on the phone
//   data/board.json               featured lists and their price history for the website's Discover screen
//   data/sealed.json              sealed products: [id, name, type, setId, market, lowestAsk, image]
//   data/index-ja.json            the same for Japanese cards

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setImageMode } from './store.js';
import { safeJSON, log } from './lib/util.js';
import { buildIndex, byPrinting } from './catalogIndex.js';
import { sealedIndex, sealedHistory } from './sealed.js';
import { buildJapaneseIndex } from './japan.js';
import { buildBoard } from './board.js';

const SHARDS = 128;
export const shardOf = (id) => {
  const n = Number(String(id).replace(/^\D+/, ''));
  if (Number.isFinite(n)) return n % SHARDS;
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % SHARDS;
};

function write(dir, file, data) {
  const path = join(dir, file);
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
}

export { byPrinting };

export async function exportStatic({ db, api, outDir, minDetailUsd = 1 }) {
  setImageMode('direct');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const get = (path, query = {}) => api('GET', path, query);

  const status = await get('/api/status');
  delete status.lanUrls;
  status.static = true;
  status.exportedAt = Date.now();
  write(outDir, 'status.json', status);
  write(outDir, 'market.json', await get('/api/market'));
  write(outDir, 'deals.json', await get('/api/deals', { limit: '2000' }));
  // Every spread (the website filters and re-ranks them with your own costs).
  const spreads = await get('/api/spreads', { limit: '200', sort: 'profit' });
  const all = [];
  for (let off = 0; off < spreads.total && off < 4000; off += 200) all.push(...(await get('/api/spreads', { limit: '200', sort: 'profit', offset: String(off) })).items);
  write(outDir, 'spreads.json', { items: all, total: all.length });

  const sets = await get('/api/sets');
  write(outDir, 'sets.json', sets);
  for (const s of sets.items) write(outDir, `sets/${s.id}.json`, await get(`/api/sets/${s.id}`));

  // Card detail, sharded so one card page loads one small file.
  const ids = db.all(`SELECT DISTINCT card_id FROM valuations WHERE (raw >= ? OR psa10 IS NOT NULL)`, minDetailUsd).map((r) => r.card_id);
  const shards = Array.from({ length: SHARDS }, () => ({}));
  for (const id of ids) {
    const d = await get(`/api/cards/${encodeURIComponent(id)}`);
    if (!d || d.error) continue;
    // Keep files small: history is already thinned (daily → weekly → monthly); drop empty
    // graded columns from each point. No holdings (those live in accounts).
    for (const v of Object.keys(d.history)) {
      d.history[v] = d.history[v].map((p) => { const q = [...p]; while (q.length > 2 && q[q.length - 1] == null) q.pop(); return q; });
    }
    delete d.holdings;
    delete d.watch;
    shards[shardOf(id)][id] = d;
  }
  shards.forEach((cards, i) => write(outDir, `cards/${i}.json`, { cards }));

  const index = buildIndex(db);
  const cards = index.cards;
  write(outDir, 'index.json', index);
  write(outDir, 'sealed.json', sealedIndex(db));
  // Sealed price history, sharded like card detail so a product page loads one small file.
  const boxes = Array.from({ length: SHARDS }, () => ({}));
  for (const [id, points] of sealedHistory(db)) boxes[shardOf(id)][id] = points;
  boxes.forEach((items, i) => write(outDir, `sealed/${i}.json`, { items }));
  // Japanese cards, in their own file (see japan.js).
  const japan = buildJapaneseIndex(db);
  if (japan.cards.length) write(outDir, 'index-ja.json', japan);

  const series = (id, variant) => (shards[shardOf(`tcg:${id}`)][`tcg:${id}`]?.history?.[variant] ?? []).filter((p) => p[1] != null).map((p) => [p[0], p[1]]);
  const allIds = [...cards, ...(japan.cards ?? [])].map((c) => c[0]).concat(sealedIndex(db).items.map((i) => i[0]));
  write(outDir, 'board.json', buildBoard({ cards, allIds, seriesOf: series }));

  log.info(`export: ${cards.length} cards in index, ${japan.cards.length} Japanese, ${ids.length} detail pages, ${sets.items.length} sets → ${outDir}`);
  return { cards: cards.length, details: ids.length, sets: sets.items.length };
}

export { safeJSON };
