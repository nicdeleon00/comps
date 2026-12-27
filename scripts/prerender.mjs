// Gives every page of the site its own real HTML file.
//
// The site is one page that rewrites itself as you move around it. GitHub Pages knows nothing
// about that: asked for /deals it finds no such file, serves 404.html and says "404 Not Found"
// while doing it. The page looks right to a person, but anything that reads the response rather
// than looking at it — iMessage, Discord, Slack, WhatsApp, a search engine — sees a 404 and gives
// up. A link to a collection pastes as a bare grey URL.
//
// So each page gets a file of its own at the path it lives at, which Pages serves with a plain
// 200, carrying a title, a description and a picture for the preview. The app boots the same way
// afterwards and takes over; none of this changes what a person sees once the page has loaded.
//
// Usage: node scripts/prerender.mjs <dist dir> [site origin]

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2];
const origin = (process.argv[3] ?? 'https://nicdeleon00.github.io/comps').replace(/\/$/, '');
if (!dist) {
  console.error('usage: node scripts/prerender.mjs <dist dir> [site origin]');
  process.exit(1);
}

/**
 * The pages worth describing. `index` false keeps a page out of search results: the personal ones
 * hold nothing a stranger could use, and a search hit on someone's settings page helps nobody.
 */
const PAGES = [
  ['/', 'Comps — what your cards are worth',
    'Scan a card and see what it sells for. Real prices, updated daily, for every Pokémon set in English, Japanese and Chinese.'],
  ['/collection', 'Your collection',
    'Every card you own, what it cost you and what it is worth now.', false],
  ['/market', 'Market',
    'What cards are selling for right now, and what moved this week.'],
  ['/deals', 'Deals',
    'Cards listed well under what they are worth, with the asking price and the gap shown plainly.'],
  ['/grading', 'Grading',
    'What a raw card is worth graded, and whether the grading fee leaves anything over.'],
  ['/sealed', 'Sealed',
    'Booster boxes, elite trainer boxes and tins, and what they go for.'],
  ['/stock', 'Stock',
    'Which shops near you actually have it on the shelf, checked through the day.'],
  ['/trade', 'Trade',
    'Put up the cards you will part with, list the ones you want, and find collectors holding them.'],
  ['/collectors', 'Collectors',
    'Collectors who have shared what they own and what they are after.'],
  ['/sets', 'Sets',
    'Every Pokémon set, when it came out and what it is worth now.'],
  ['/mastersets', 'Master sets',
    'How close you are to finishing a set, card by card.'],
  ['/together', 'Together',
    'Two collections side by side: what you have between you, and who is holding it.', false],
  ['/calc', 'Trade calculator',
    'Two piles at market price, each counted at whatever percentage you agree on.'],
  ['/report', 'Collection report',
    'A printable list of everything you own, what it cost and what it is worth now.', false],
  ['/sales', 'Sales',
    'Cards you have sold, what you made on them and what they owed you.', false],
  ['/history', 'History',
    'Everything you have scanned, in the order you scanned it.', false],
  ['/watchlist', 'Watchlist',
    'Cards you are keeping an eye on, and what they have done since.', false],
  ['/settings', 'Settings', 'Your account and how the app behaves.', false],
];

const SITE = 'Comps';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The tags a link preview reads.
 *
 * `image` defaults to the site's own picture, which is made for the shape previews want (1200×630,
 * shown wide). A card's own picture is tall instead, so a card page passes `tall: true`: the wide
 * Twitter card would slice the top and bottom off it, and the small square one shows it whole.
 */
function meta({ title, description, url, index, image, tall }) {
  const img = image ?? `${origin}/og.png`;
  // A tab and a search result want the site's name too; a preview card gets it from og:site_name.
  const full = title === SITE || title.startsWith(`${SITE} `) ? title : `${title} · ${SITE}`;
  return [
    `<title>${esc(full)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    index === false ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(url)}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Comps" />',
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:image" content="${esc(img)}" />`,
    tall ? '' : '<meta property="og:image:width" content="1200" />',
    tall ? '' : '<meta property="og:image:height" content="630" />',
    `<meta name="twitter:card" content="${tall ? 'summary' : 'summary_large_image'}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${esc(img)}" />`,
  ].filter(Boolean).join('\n    ');
}

/**
 * Swaps the built page's own title and description for this page's, and adds the preview tags.
 * Everything else — the scripts, the styles, the icons — is left exactly as the build made it.
 */
function page(shell, tags) {
  return shell
    .replace(/\s*<title>[^<]*<\/title>/, '')
    .replace(/\s*<meta name="description"[^>]*>/g, '')
    .replace(/\s*<meta (?:property|name)="(?:og|twitter):[^"]*"[^>]*>/g, '')
    .replace(/\s*<!--[^>]*How a link to the site looks[\s\S]*?-->/, '')
    .replace('</head>', `  ${tags}\n  </head>`);
}

const shell = readFileSync(join(dist, 'index.html'), 'utf8');
let written = 0;

/** Writes one page's file at the path it is served from: "deals" becomes dist/deals/index.html. */
function writePage(path, fields) {
  const dir = path === '' ? dist : join(dist, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), page(shell, meta(fields)));
}

for (const [path, title, description, index] of PAGES) {
  writePage(path === '/' ? '' : path.slice(1), {
    title, description, index, url: path === '/' ? `${origin}/` : `${origin}${path}`,
  });
  written++;
}

/**
 * Every card and every set, from the catalogue the export step just wrote.
 *
 * It is 28,000-odd folders, which sounds reckless and is not: the files are nearly identical, so
 * git packs the lot into about 5 MB and writing them takes a second. A card link is the one people
 * actually paste at each other, so it is the one most worth getting right.
 */
function catalogue() {
  let idx;
  try {
    idx = JSON.parse(readFileSync(join(dist, 'data', 'index.json'), 'utf8'));
  } catch {
    console.log('no data/index.json yet — skipping card and set pages');
    return 0;
  }

  const money = (n) => `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`;
  // 1st Edition printings are the exception, not what someone means by "the card".
  const regular = (vars) => vars.find((v) => !/^1stEdition/i.test(v[0])) ?? vars[0];
  let n = 0;

  for (const [id, name, groupId, number, total, rarity, vars] of idx.cards) {
    const set = idx.sets[groupId];
    const v = regular(vars ?? []);
    const price = v?.[1] ?? null;
    const where = [set?.[0], number && total ? `#${number}/${total}` : number && `#${number}`, rarity]
      .filter(Boolean).join(' · ');
    writePage(`card/tcg:${id}`, {
      title: price ? `${name} — ${money(price)}` : name,
      description: price
        ? `${where}. About ${money(price)} in Near Mint, from real sales and updated daily.`
        : `${where}. No price for this one yet.`,
      url: `${origin}/card/tcg:${id}`,
      image: `${idx.imageBase}${id}_in_1000x1000.jpg`,
      tall: true,
    });
    n++;
  }

  for (const [id, s] of Object.entries(idx.sets)) {
    const [setName, , series, released] = s;
    const year = released ? released.slice(0, 4) : null;
    writePage(`sets/${id}`, {
      title: setName,
      description: [series, year && `released ${year}`].filter(Boolean).join(', ')
        ? `${[series, year && `released ${year}`].filter(Boolean).join(', ')}. Every card in the set and what it is worth now.`
        : 'Every card in the set and what it is worth now.',
      url: `${origin}/sets/${id}`,
    });
    n++;
  }
  return n;
}

// Anything with no file of its own — someone's shared collection, a trader's page — still lands here.
// It cannot carry that page's own title, because Pages picks the file before the app has run, but
// it should at least say what the site is rather than showing the collection page's wording.
writeFileSync(join(dist, '404.html'), page(shell, meta({
  title: 'Comps',
  description: 'Scan a card and see what it sells for. Real prices, updated daily.',
  url: `${origin}/`,
  index: false,
})));

const extra = catalogue();

console.log(`prerendered ${written} pages, ${extra} cards and sets, and 404.html into ${dist}`);
