# Team log

Newest first. A few plain-English lines per Manager run: what shipped, what's next, what's blocked.

## 2026-12-27

- Shipped: sealed boxes in search, CSV and the app; a Together view of two collections; the scanner says when you or a collector already have a card; record a sale (with a sales spreadsheet); sale lists; duplicates, weekly movers and lot prices; a warning on doubtful prices; sealed products on set pages. Database updated after a backup; no rows lost.
- Then shipped: shared wishlist, give a card, and sales, gifts and wishlists on iPhone. Database updated again after a backup.
- Then shipped: card reveal and sale animations on web and iPhone, the trade calculator, the missing-card list and the printable report. Several of these, and the wishlist and gifts, went in before the team's security check.
- Open: #204 to #212 (fixes and stock work), waiting for Security.
- eBay needs your own keys (docs/EBAY.md).

## 2026-12-26

- Sealed boxes on the website now have a price chart, the 7 and 30 day change, a watch star and Add to collection. They count in your total.
- The chart starts from today's price, so it needs a few days to fill in. Also fixed: box prices could be out of date.
- Not yet: boxes in search, and the iPhone app shows a saved box without a price.

## 2026-12-25

- Sealed boxes now have their own page on the website: the market price, the lowest asking price and how old the price is. Still to come: adding them to your collection, price changes, a chart and the watch star.

## 2026-12-21

- Master Set values are live on the website: set value, what you own, what's missing, and a price on every slot (real prices only, Near Mint where that's all we have). It had no screenshots, so please look at the Master Sets page. The app version comes next.

## 2026-12-19

- Prices now come only from the free Open TCG API (#128). The old Cardmarket and PriceCharting sources are gone, and the live prices match the API to the cent.
- The scheduled price run was being dropped by GitHub, so prices went stale. The 15-minute stock job now starts a price run when the last good one is over 3 hours old (#130).
- Security review of the pricing code is recorded in SECURITY.md: OK.
- The "Web (pricing)" session was marked blocked on `docs/design/settings.md`. That file and the Settings cleanup shipped (#124, #125, #126), so nothing is waiting.

## 2026-12-18 (third pass)

- Merge pass: 4 iPhone changes merged, all reviewed by Security. Master Set values (Set value, You own, Missing, a price on every card, Near Mint labels). Select several cards and move them to a binder. The scanner can add to a chosen binder. The tab bar is now five places: Collection, Sets, Scan, Market, Collectors.
- Trade, offers, messages and share links are all still there (Trade lives under Collectors, Deals and Stock under Market). No data changes, no database changes.
- Next: check the new build on a phone, then profit and loss on iPhone.

## 2026-12-18 (second pass)

- Merge pass (owner asked): 12 changes merged. Lightly used prices for worn cards (LP, MP, HP, damaged) now come from a free source, with limits on stored text. Specs for Master Set values, Sets, and Collectors and Trade as one area. One chart style rolled out to Stock history on the website and to the card page, Collection and Stock on iPhone. Sealed products: data first, then a Sealed page on the website. Binders on iPhone. The extension updater is harder to trick.
- No database changes. The owner chose no size cap and no price ceiling on the new price source: real prices stay real.
- Next: check the first price refresh with the new source, then profit and loss on iPhone and the Sets and Master Sets build.

## 2026-12-18

- Merge pass (owner asked): 2 changes merged. The one-map-of-the-app design spec (how you move around the app, the same on web and iPhone) and the first part of the shared chart on the website (one chart style, one range picker, one set of empty and error states).
- No database changes, no app changes. Next: the other website charts switch to the shared chart, then the iPhone app follows the map.

## 2026-12-17

- Merge pass (owner asked): 9 changes merged. Sideways rows on the website (Deals eras, Trade cards) now scroll with a mouse wheel and by touch, and the app's Deals bar and offer composer scroll properly. Also binders (select cards and move them), profit and loss on the website, Jumbo cards left out of graded and live deals in the app, "what you paid" on app rows, sealed product rules, and the chart style spec.
- Two duplicate scroll fixes (#88, #93) were closed. No database changes this time.

## 2026-12-15

- Evening merge pass (owner asked): 14 more changes merged. Website watchlist price alerts (the alert job, with its database update applied after a backup); in the app, CSV import matching, the wishlist (watch a card, the Watching chip in Deals, the alert settings), profit/loss, Jumbo cleanups, and a chart date fix; plus a design-system page and easier-to-read light text. Left for the next runs: 9 changes that clash with newer code (the authors will update them) and the app's Stock hiding (#74), whose checks haven't passed yet.

- **Second power hour ended early (17:35–18:00 UTC) to save usage: 19 changes merged.** Shipped: the Stock page now hides results that probably aren't really there, with a plain reason on each and no alerts for them. Also CSV import/export on the website and CSV export in the app, condition prices in the app, the design system on the card page and Stock page, and three security fixes.
- Still open: the app's wishlist, CSV import, profit/loss and Stock hiding (waiting on builds and screenshots), plus some design-system pages that need a rebase.
- New schedule: Manager daily at 08:23 UTC, Security daily, other agents Mon/Wed/Fri. Runs stay short.

- Second power hour (until 18:45 UTC). New from the owner: the Stock page will learn to hide results that probably aren't really in stock, using clear rules from the stock history (T29–T31). Also queued: binders, profit/loss and sealed products on both platforms (T32–T36), and the design system rollout (T37).

- **Work hour done (16:13–17:22 UTC): 29 changes merged.** Shipped: condition prices and Jumbo cards on the website, an account-takeover fix in the app, large-text support in the app, safer share links and extension, database limits, and tighter workflow keys. Designs are done for Jumbo cards, condition prices, CSV, wishlist alerts, binders, sealed products, profit/loss, and a shared design system.
- Next: condition prices and Jumbo cards in the app (waiting on screenshots), CSV import/export (website draft open), then wishlist alerts on both. The agents are back on their normal schedule.

- New direction from the owner: hands-off, Collectr parity first, pro-level and not AI-looking. The roadmap now leads with CSV, wishlist alerts, binders, sealed products, profit/loss and a widget. UI/UX has four new design tasks (T21–T24), including a shared design system.
- The team now applies database updates itself (with a backup first). Your to-do list is empty.

- Work hour, second half: the website now shows prices by condition and has Jumbo cards. The app's card and Collection screens work at the largest text sizes, and an account-takeover risk in app links is fixed. The designs for Jumbo cards and CSV import/export are done, and the automatic jobs keep their keys tighter.
- Next: condition prices and Jumbo cards in the app, CSV import/export on both, and a wishlist with price alerts.

- Work hour, first half: 9 changes shipped. Condition prices are now read from the price source where it gives them, card images in the app use less memory, the add-card sheet fits small phones, share links are harder to misuse, and the designs for condition prices plus two screen reviews are in.
- Chinese card prices: there's no free source of real prices yet, so for now they show no price. Nothing is made up.
- To stop merge clashes, workers no longer edit the task board themselves.

- The owner asked for one hour of non-stop teamwork. Every agent was told to keep going task after task until 17:20 UTC, with Security reviewing and the Manager merging as soon as things are ready. Six more tasks were added (T9–T14) so nobody runs out of work.

- Shipped: limits that stop strangers from filling up the free database with fake listings or trade messages. You need to run the database update (see your to-do list).
- Waiting: condition prices (T1), cleaner workflow runs (T5), and faster card images in the app (T4) are ready and wait only for a security check. The Jumbo card design (T2) needs a quick rebase.
- Next for Security: limit how much text one account can save (T8).

- Manager first run: no pull requests yet, nothing to merge. All automatic jobs (prices, website, nearby stock, iPhone build) are passing.
- Today's price refresh used up all 100 free daily credits, so we still can't see whether the price source gives used-condition prices. Web will make sure that check always runs (T1).
- Added two tasks: a design for showing condition prices (T6) and a security check of the automatic jobs (T7).

- The team was set up: Manager, UI/UX, Web, iOS and Security agents run on their own schedules.
- First tasks are on the board: condition prices, Jumbo card design, a database security audit, app scrolling with big collections, and workflow health.
