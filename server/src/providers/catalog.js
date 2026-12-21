// Catalog helpers shared by the Open TCG API provider and the Japanese catalog: printing names,
// eras, set names, Jumbo cards and the mapping from an API product to a catalog card.

const SUBTYPE = {
  Normal: 'normal',
  Holofoil: 'holofoil',
  'Reverse Holofoil': 'reverseHolofoil',
  '1st Edition Holofoil': '1stEditionHolofoil',
  '1st Edition Normal': '1stEditionNormal',
  '1st Edition': '1stEditionNormal',
  'Unlimited Holofoil': 'unlimitedHolofoil',
  Unlimited: 'normal',
};

export function variantKey(subTypeName) {
  if (SUBTYPE[subTypeName]) return SUBTYPE[subTypeName];
  const words = String(subTypeName || 'default').split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('') || 'default';
}

// Era of a set, from its TCGplayer name, falling back to its release date.
const SERIES_RULES = [
  [/^ME\d*:|^ME:|^MEE:|^MEP\b|Mega Evolution/i, 'Mega Evolution'],
  [/^SV\d*:|^SV:|^SVE:|^SVP\b|Scarlet & Violet/i, 'Scarlet & Violet'],
  [/^SWSH\d*:|^SWSH:|Sword & Shield|Shining Fates|Champion's Path|^Celebrations|^Pokemon GO$/i, 'Sword & Shield'],
  [/^SM\b|^SM -|Hidden Fates|Detective Pikachu|Dragon Majesty|Shining Legends|Cosmic Eclipse/i, 'Sun & Moon'],
  [/^XY\b|^XY -|^Generations|Double Crisis|Kalos Starter/i, 'XY'],
  [/Black and White|^BW |Legendary Treasures|Plasma (Storm|Freeze|Blast)|Boundaries Crossed|Dragon Vault|Dragons Exalted|Dark Explorers|Next Destinies|Noble Victories|Emerging Powers/i, 'Black & White'],
  [/HeartGold|HGSS|Call of Legends|^Triumphant|^Undaunted|^Unleashed/i, 'HeartGold & SoulSilver'],
  [/Platinum|^Arceus|Supreme Victors|Rising Rivals|^Rumble|Diamond and Pearl|^DP |Stormfront|Legends Awakened|Majestic Dawn|Great Encounters|Secret Wonders|Mysterious Treasures/i, 'Diamond & Pearl'],
  [/^EX\b|^EX Trainer/i, 'EX'],
  [/^Expedition|^Aquapolis|^Skyridge|e-Reader/i, 'e-Card'],
  [/^Neo |Southern Islands/i, 'Neo'],
  [/^POP Series/i, 'POP'],
  [/Legendary Collection|^Base Set|^Jungle$|^Fossil$|^Team Rocket$|^Gym |WoTC|Best of Promos/i, 'Wizards of the Coast'],
];
const SERIES_BY_DATE = [
  ['2025-09-01', 'Mega Evolution'], ['2023-03-01', 'Scarlet & Violet'], ['2020-02-01', 'Sword & Shield'], ['2017-02-01', 'Sun & Moon'],
  ['2014-02-01', 'XY'], ['2011-04-01', 'Black & White'], ['2010-02-01', 'HeartGold & SoulSilver'], ['2007-05-01', 'Diamond & Pearl'],
  ['2003-06-01', 'EX'], ['2001-09-01', 'e-Card'], ['2000-12-01', 'Neo'], ['1990-01-01', 'Wizards of the Coast'],
];

export const SERIES_ORDER = ['Mega Evolution', 'Scarlet & Violet', 'Sword & Shield', 'Sun & Moon', 'XY', 'Black & White', 'HeartGold & SoulSilver',
  'Diamond & Pearl', 'EX', 'POP', 'e-Card', 'Neo', 'Wizards of the Coast', 'Promos & other'];

export function seriesFor(name, released) {
  for (const [re, s] of SERIES_RULES) if (re.test(name)) return s;
  if (released) for (const [d, s] of SERIES_BY_DATE) if (released >= d) return s;
  return 'Promos & other';
}

/** "SWSH07: Evolving Skies" -> "Evolving Skies", "SM - Cosmic Eclipse" -> "Cosmic Eclipse". */
export function cleanSetName(name) {
  return String(name)
    .replace(/^(?:ME|SV|SWSH|SM|XY|MEE|SVE)\d*\s*:\s*/i, '')
    .replace(/^(?:SM|XY)\s+-\s+/i, '')
    .trim();
}

/** Oversized cards: any set named "Jumbo" (TCGplayer's "Jumbo Cards", and any future one). */
export const isJumboSet = (name) => /\bjumbo\b/i.test(String(name ?? ''));

/**
 * A Jumbo card's name, TCGplayer-style, split into the card's name and where it came from:
 * "Charizard EX - XY17 (XY Black Star Promos)" -> { name: "Charizard EX", origin: "XY Black Star Promos" }.
 */
export function jumboName(raw) {
  const num = '[A-Za-z]*\\d+[a-z]?(?:\\/[A-Za-z]*\\d+)?';
  let name = String(raw)
    .replace(/\s+-\s+Jumbo Card\s*$/i, '')
    .replace(new RegExp(`\\s+-\\s+${num}(?:\\s*[&+]\\s*${num})*(?=\\s*(?:[([]|$))`, 'g'), '');
  // A trailing "[Winner]" belongs with the origin: "(e-League) [Winner]" -> "e-League Winner".
  const tag = name.match(/\s*\[([^\]]*)\]\s*$/);
  if (tag) name = name.slice(0, tag.index);
  let origin = null;
  const m = name.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (m && m[1].trim()) {
    name = m[1];
    if (!/^unnumbered$/i.test(m[2].trim())) origin = m[2].trim() || null;
  }
  if (tag?.[1].trim()) origin = [origin, tag[1].trim()].filter(Boolean).join(' ');
  return { name: name.replace(/\s+/g, ' ').trim(), origin };
}

const IMG = 'https://tcgplayer-cdn.tcgplayer.com/product';
const MAX_NAME = 200;

/** A card-image URL only if it is a TCGplayer product picture; built from the id, never from free text. */
export const productImage = (id, size = '200w') => (Number.isInteger(Number(id)) && Number(id) > 0 ? `${IMG}/${Number(id)}_${size}.jpg` : null);

/** Maps one Open TCG API product (from /cards) to a catalog card, or null for a product with no card number. */
export function mapProduct(p, set) {
  const jumbo = isJumboSet(set.cleanName ?? set.name);
  if (!p || !Number.isInteger(p.id) || !p.name) return null;
  const numberRaw = p.number;
  if (!numberRaw && !jumbo) return null;
  const [number, total] = String(numberRaw ?? '').split('/').map((s) => s.trim());
  const j = jumbo ? jumboName(p.name) : null;
  const name = (j ? j.name : String(p.name).replace(/\s+-\s+[A-Za-z]*\d+[a-z]?(?:\/[A-Za-z]*\d+)?\s*$/, '').trim()).slice(0, MAX_NAME);
  const baseName = name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const rarity = p.rarity && p.rarity !== 'None' ? String(p.rarity).slice(0, 60) : null;
  return {
    id: `tcg:${p.id}`,
    game: 'pokemon',
    name,
    setName: set.cleanName,
    setCode: set.abbreviation || null,
    number,
    printedTotal: total || null,
    rarity,
    releaseDate: set.released,
    image: productImage(p.id),
    imageLarge: productImage(p.id, '400w'),
    ext: { groupId: set.groupId, series: set.series, baseName, productId: p.id, origin: j?.origin ?? undefined },
  };
}

/**
 * One /pricing answer to quotes: market and low per printing. Only real market prices count.
 * `names` is the printing-name -> key map learned from /skus (which carries the API's stable `vid`),
 * so a printing renamed on their side keeps the key its history is already under.
 */
export function mapPricing(body, known, names) {
  const out = [];
  for (const [pid, row] of Object.entries(body?.prices ?? {})) {
    if (!known.has(`tcg:${pid}`)) continue;
    for (const [sub, v] of Object.entries(row?.tcg ?? {})) {
      const market = num(v?.market);
      if (market == null) continue;
      const vk = names?.get(sub) ?? variantKey(sub);
      if (!vk || vk.length > 40) continue;
      out.push({ cardId: `tcg:${pid}`, variant: vk, source: 'tcgplayer', currency: 'USD', data: { market, low: num(v?.low) } });
    }
  }
  return out;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null);

/** Tags one /sets row with its era and a usable release date, in the shape the catalog code expects. */
export function prepareSets(sets) {
  // Many old or odd sets share a placeholder date; don't trust those.
  const counts = new Map();
  for (const s of sets) counts.set(s.published_on, (counts.get(s.published_on) ?? 0) + 1);
  return sets.map((s) => {
    const d = typeof s.published_on === 'string' ? s.published_on.slice(0, 10) : null;
    const released = d && counts.get(s.published_on) < 6 ? d : null;
    const name = String(s.name ?? '').slice(0, MAX_NAME);
    return { ...s, groupId: s.id, name, abbreviation: s.abbreviation, released, cleanName: cleanSetName(name), series: seriesFor(name, released) };
  });
}
