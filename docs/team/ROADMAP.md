# Roadmap

The Manager owns this list and keeps it in priority order. The goal: everything a collector wants from Collectr, plus what it lacks, for free.

## Next, as of 2026-12-27

Built and waiting for review: #171 to #175, #178 to #183, #185, #187 and #188.

Merge order (tested to merge cleanly): #171, #172, #173, #174, #175, #178, #179, #180, #181, #182, #183, #185, #187, #188.
#173, #179, #180 and #181 change the database: back up and run `apply-schema` after merging them.

Once they're all live: write the owner one summary (what went live, what's open), and send one phone ping.

Open after that: eBay listings need the owner's keys (`docs/EBAY.md`); there is no allowed source of sold prices.

## Now (Collectr parity, pro-level)

The owner wants parity with Collectr and the other trackers first, built to a pro standard that doesn't look AI-made (see "Quality bar" in RULES.md). Each feature: UI/UX spec first, then Web and iOS from that spec.

1. **CSV import/export:** spec done; Web T17, iOS T18.
2. **Wishlist with price alerts** (free ntfy push): spec T19.
3. **Several binders/portfolios** per user, each with its own value and chart: spec T21.
4. **Sealed products:** booster boxes, ETBs, tins with real prices: spec T22.
5. **Profit/loss:** what you paid against what it's worth, per card, per binder and overall: spec T23.
6. **Home Screen widget:** portfolio value and today's change (iOS).
7. **Design system pass:** one type scale, spacing scale and colour set shared by web and iOS, applied screen by screen.
8. Keep finishing: condition prices and Jumbo cards in the app, price alerts on owned cards (±10%), set completion polish.

Ongoing: Chinese card prices when a free real source appears (none today); keep every workflow green.

## Better than Collectr

- Graded vs raw "should I grade this?" spread, clear and honest, with fees.
- Home Screen widget: portfolio value and today's change.
- Offline-first app: everything works without signal and syncs later.
- Faster scanning: batch scan, with a review screen for many cards at once.
- Collectors directory and trading: better search, filters (area, trader, set) and trade-fit suggestions.
- Price history you can trust: show the source and date on every price.
- Accessibility: Dynamic Type, VoiceOver, contrast.

## Later

- Backups: a weekly export of the database to the repo's releases (free), plus a restore guide.
- A test copy of the website and database for trying changes safely.
- Other games (One Piece, Lorcana) if they're free to price.

## Never

- Paid services other than the one PokemonPriceTracker plan.
- Copying Collectr's look, names or wording.
- Ads or selling user data.
