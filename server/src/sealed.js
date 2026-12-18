// Sealed products (docs/design/sealed.md): what kind of product a name is, and
// whether it is something to collect at all. Pure functions, no I/O.

// First match wins, in the order from the design doc.
const TYPES = [
  ['Booster Box', /\bbooster box\b/i],
  ['Elite Trainer Box', /\belite trainer box\b|\betb\b/i],
  ['Booster Bundle', /\bbooster bundle\b/i],
  ['Booster Pack', /\b(sleeved )?booster pack\b/i],
  ['Blister', /\bblister\b/i],
  ['Tin', /\btin\b/i],
  ['Collection Box', /\bcollection\b|\bbox set\b/i],
  ['Build & Battle', /\bbuild (&|and) battle\b/i],
  ['Case', /\bcase\s*$/i],
  ['Display', /\bdisplay\s*$/i],
];

/** Product type label for a sealed product name. */
export function sealedType(name) {
  const n = String(name ?? '');
  for (const [label, re] of TYPES) if (re.test(n)) return label;
  return 'Sealed';
}

// Not sealed product to collect: code cards, sleeves, deck boxes, playmats, binders...
const NOT_COLLECTIBLE = /\b(code card|sleeves?(?! booster)|deck box|playmat|play mat|binder|portfolio|album|deck shield|dice|coin|pin collection pin|figure only)\b/i;

/** True when a numberless product is an accessory or code card rather than sealed product. */
export function isSealedAccessory(name) {
  const n = String(name ?? '');
  return NOT_COLLECTIBLE.test(n.replace(/sleeved booster pack/gi, ''));
}

/** Map a search word to the type it means (`etb`, `bb`), or null. */
export function sealedTypeAlias(word) {
  const w = String(word).toLowerCase();
  if (w === 'etb') return 'Elite Trainer Box';
  if (w === 'bb' || w === 'booster box') return 'Booster Box';
  return null;
}

/** TCGplayer products of one set that are sealed product (no card number, not an accessory) as table rows. Null price when there is no market price. */
export function sealedRows(products, group) {
  const rows = [];
  for (const p of products ?? []) {
    const hasNumber = (p.extendedData ?? []).some((e) => e.name === 'Number' && e.value);
    if (hasNumber || isSealedAccessory(p.name)) continue;
    rows.push({ id: `tcg:${p.productId}`, groupId: String(group.groupId), name: String(p.name).trim(), type: sealedType(p.name), image: p.imageUrl || `https://tcgplayer-cdn.tcgplayer.com/product/${p.productId}_200w.jpg` });
  }
  return rows;
}

/** Stores a set's sealed products (names and types). */
export function upsertSealed(db, rows, now = Date.now()) {
  db.tx(() => {
    for (const r of rows) {
      db.run(`INSERT INTO sealed (id, group_id, name, type, image, updated_at) VALUES (?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET group_id = excluded.group_id, name = excluded.name, type = excluded.type, image = excluded.image`, r.id, r.groupId, r.name, r.type, r.image, now);
    }
  });
}

/** Today's market and lowest-ask prices for the sealed products we know in a set. Real market price only: no price stays null. */
export function updateSealedPrices(db, groupId, priceRows, now = Date.now()) {
  const known = new Set(db.all('SELECT id FROM sealed WHERE group_id = ?', String(groupId)).map((r) => r.id));
  const best = new Map();
  for (const r of priceRows ?? []) {
    const id = `tcg:${r.productId}`;
    if (!known.has(id)) continue;
    const market = typeof r.marketPrice === 'number' && r.marketPrice > 0 ? r.marketPrice : null;
    const low = typeof r.lowPrice === 'number' && r.lowPrice > 0 ? r.lowPrice : null;
    const cur = best.get(id);
    if (!cur || (market ?? 0) > (cur.market ?? 0)) best.set(id, { market, low: low ?? cur?.low ?? null });
  }
  db.tx(() => {
    for (const id of known) {
      const b = best.get(id);
      db.run('UPDATE sealed SET market = ?, low = ?, updated_at = ? WHERE id = ?', b?.market ?? null, b?.low ?? null, now, id);
    }
  });
}

/** data/sealed.json rows: [productId, name, type, setId, market, lowestAsk, imageUrl]. */
export function sealedIndex(db) {
  const items = db.all('SELECT id, name, type, group_id, market, low, image FROM sealed ORDER BY group_id, name')
    .map((r) => [Number(r.id.slice(4)), r.name, r.type, r.group_id, r.market, r.low, r.image]);
  return { v: 1, updatedAt: Date.now(), items };
}
