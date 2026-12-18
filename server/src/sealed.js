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

/** data/sealed.json rows: [productId, name, type, setId, market, lowestAsk, imageUrl]. Only products with a real market price. */
export function sealedIndex(db) {
  const items = db.all('SELECT id, name, type, set_id, market, low, image FROM sealed WHERE market > 0 ORDER BY set_id, name')
    .map((r) => [r.id, r.name, r.type, r.set_id, r.market, r.low, r.image]);
  return { v: 1, updatedAt: Date.now(), items };
}
