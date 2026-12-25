# What a link to Comps looks like when you paste it

A link is often the first thing someone sees of this site — pasted into a group chat, a Discord
server, a forum. Until now every one of them arrived as a bare grey URL.

## Why they were broken

The site is one page that rewrites itself as you move around. GitHub Pages knows nothing about
that. Asked for `/deals` it finds no such file, so it serves `404.html` — and, importantly, says
**404 Not Found** while doing it. A person sees the right page, because the app boots and takes
over. Anything that reads the response instead of looking at it does not: iMessage, Discord, Slack,
WhatsApp and every search engine see a 404 and give up.

So the page worked and the link looked broken.

## What we do instead

`scripts/prerender.mjs` runs at publish time, after the data export, and writes a real file for
every page at the path it is served from — `dist/deals/index.html` for `/deals`. Pages finds the
file, answers 200, and the preview tags in its head are the ones that page wants.

Three kinds of page get a file:

- **The fixed pages** — collection, market, deals, grading, sealed, stock, trade, collectors, sets,
  master sets, history, watchlist, settings. Each has its own title and a sentence describing it.
- **Every card.** 28,000-odd folders, which sounds reckless and is not: the files are nearly
  identical, so git packs the whole site into about 16 MB and writing them takes two seconds. A card
  link is the one people actually paste at each other, so it is the one most worth getting right.
  The preview shows the card's own picture, its set and number, and what it is worth.
- **Every set**, the same way.

Everything else still lands on `404.html`, which now at least describes the site rather than
wearing the collection page's wording.

## Rules worth keeping

- **The personal pages carry `noindex`.** Collection, history, watchlist and settings hold nothing a
  stranger could use, and a search hit on someone's settings page helps nobody. They still get a
  200 and a title, because the point is that the link works, not that Google sees it.
- **A card's picture is tall, so card pages ask for the small Twitter card.** The wide one would
  slice the top and bottom off the card. Everything else uses the wide card and `og.png`.
- **Prices in a title are real prices.** They come from the same export as the rest of the site and
  are rewritten every publish, so a shared card link shows what the card was worth that morning,
  not whenever the page was built.

## What still has no preview

Shared collections (`/s/<code>`) and trader pages (`/trade/u/<handle>`) cannot be pre-rendered: they
exist in the database, not the catalogue, and the publish job does not know what codes exist. A
shared collection link still opens correctly — it just previews as the site rather than as that
collection. Fixing it would mean listing share codes in a public file, which is a decision about
privacy rather than about previews, and worth asking before doing.

## The picture

`web/public/og.png` is 1200×630, built from the site's own serif and colours rather than a stock
gradient. Its content sits on the left so a square crop still reads. Regenerate it by hand if the
wording changes; it is a committed file, not a build step, so nothing in CI depends on a browser.
