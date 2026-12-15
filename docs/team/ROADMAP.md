# Roadmap

The Manager owns this list and keeps it in priority order. The goal: everything a collector wants from Collectr, plus what it lacks, for free.

## Now

1. **Real condition prices.** The next "Prices & website" run logs a `graded: sample fields … prices: …` line. Check whether PokemonPriceTracker returns LP/MP/HP/DMG prices and fix `conditionsFrom` in `server/src/providers/ppt.js` if the shape differs. Show them in the app and website (no made-up cuts).
2. **Jumbo cards:** recognise them in the scanner, find and add them, and price them where a real price exists.
3. **Chinese cards:** price them (they already scan and display).
4. **Health check:** fix anything failing in the "Prices & website", "Nearby stock" or "iOS app" workflows.

## Next (Collectr parity)

- Sealed product tracking: booster boxes, ETBs, tins with prices.
- Several portfolios/binders per user, each with its own value and chart.
- Wishlist with price alerts (through the free ntfy push the stock alerts already use).
- Price alerts on owned cards ("tell me if this moves ±10%").
- CSV import/export, including imports from Collectr and TCGplayer exports.
- Profit/loss: what you paid against what it's worth, per card and overall.
- Set completion view polish (master sets already exist).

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
