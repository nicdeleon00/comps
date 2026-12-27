# Board

The Manager adds tasks, assigns owners and updates every status. Workers don't edit this file in their PRs (it caused merge conflicts); say the task id in the PR title instead.
Statuses: `todo`, `doing`, `review`, `done`, `parked`.

| id | owner | status | goal | done when |
|---|---|---|---|---|
| T1 | web | done | Check the condition-price shape PokemonPriceTracker returns and make `conditionsFrom` read it | A "Prices & website" run shows LP/MP/HP prices stored for some cards, or the PR explains with log evidence that the API doesn't return them. Note: today's run spent all 96 free credits before the sample line, so make sure the sample is logged even when the daily budget is used up (e.g. keep 1 credit for it) |
| T2 | uiux | done | Spec for Jumbo cards: how they show up in search, the scanner, collection and prices on web and iOS | `docs/design/jumbo.md` merged |
| T3 | security | done | First full audit of `supabase/schema.sql` (RLS, definer functions, what anon can call) | Findings in `docs/team/SECURITY.md`; small fixes in a PR |
| T4 | ios | done | Scroll and memory check on Collection, History and Master Sets with 1,000+ cards; fix the worst problem | PR with a measured or clearly reasoned improvement, build green |
| T5 | web | done | Fix any failing or warning-heavy step in the latest "Prices & website" and "Nearby stock" runs | Next runs are green, or the PR explains what's left |
| T6 | uiux | done | Spec for showing condition prices (NM/LP/MP/HP/DMG) on card pages, web and iOS: only real prices, clear "Near Mint" label when that's all we have | `docs/design/conditions.md` merged |
| T7 | security | done | Review the GitHub workflows for secret handling: secrets never echoed, minimal `permissions:`, no untrusted input in `run:` lines | Findings in `docs/team/SECURITY.md`; small fixes in a PR |
| T8 | security | done | Fix S1 from SECURITY.md: cap text lengths in `upsert_holdings` (e.g. notes 2,000, other text 300) and reject `user_data` values over ~256 KB, without table constraints. Touches `holdings`: no column changes, test that existing rows still sync | Schema change + tests merged, `store-test.yml`/schema tests green, OWNER-TODO entry |
| T9 | web | done | Build Jumbo cards on the website from `docs/design/jumbo.md` (start once T2 is merged) | Website matches the spec, build green, screenshots in the PR |
| T10 | ios | done | Build Jumbo cards in the iPhone app from `docs/design/jumbo.md` (start once T2 is merged) | App matches the spec, "iOS app" check green, screenshots in the PR |
| T11 | web | done | Chinese card prices: find a free, real price source (or one PPT already gives us) and store it; no estimates | Some Chinese cards show a real price, or the PR shows with evidence there's no free source |
| T12 | uiux | done | Spec for CSV import/export: our own file format, plus importing Collectr and TCGplayer exports, on web and iOS | `docs/design/csv.md` merged |
| T13 | ios | done | Accessibility pass on the card detail and Collection screens: Dynamic Type at the largest sizes, VoiceOver labels on buttons and prices | PR with before/after screenshots at the largest text size, build green |
| T14 | security | done | Fix S5 from SECURITY.md: owners may update only `title`, `show_values`, `show_trade`, `hidden`, `listed` on their share links (column grants) | Schema change + test merged, OWNER-TODO entry |
| T15 | web | done | Show condition prices on the website's card pages from `docs/design/conditions.md` | Website matches the spec, real prices only, build green, screenshots in the PR |
| T16 | ios | review | Show condition prices in the iPhone app's card page from `docs/design/conditions.md` | App matches the spec, real prices only, "iOS app" check green, screenshots in the PR |
| T17 | web | done | CSV import and export on the website, from `docs/design/csv.md` (our format first, then Collectr and TCGplayer imports) | Export and re-import round-trips a collection; build green; screenshots |
| T18 | ios | done | CSV import and export in the iPhone app, from `docs/design/csv.md`. Import only adds cards; it never changes or removes existing ones | Same file works on web and iOS; "iOS app" check green; screenshots |
| T19 | uiux | done | Spec for a wishlist with price alerts (free ntfy push, like stock alerts) on web and iOS | `docs/design/wishlist.md` merged |
| T20 | security | done | Audit dependencies (`npm audit --omit=dev` in root and `web/`) and the extension's permissions; fix small things | Findings in SECURITY.md; small fixes in a PR |
| T21 | uiux | done | Spec for several binders/portfolios per user (create, rename, move cards, each with value and chart), web and iOS. Additive data only: existing cards land in a default binder | `docs/design/binders.md` merged |
| T22 | uiux | done | Spec for sealed products (boxes, ETBs, tins): search, add, real prices, collection value | `docs/design/sealed.md` merged |
| T23 | uiux | done | Spec for profit/loss: per card, per binder and overall, using what you paid; honest when cost is missing | `docs/design/profit.md` merged |
| T24 | uiux | done | Design system: one type scale, spacing scale and colour set for web and iOS, plus a list of the screens that break it most (quality bar in RULES.md) | `docs/design/system.md` merged |
| T25 | web | done | Wishlist with price alerts on the website, from `docs/design/wishlist.md` (after T17) | Works end to end with a real ntfy push; build green; screenshots |
| T26 | ios | done | Wishlist with price alerts in the app, from `docs/design/wishlist.md` (after T16 and T10). Also fix the "No change yet" and "3M" wording UI/UX flagged on #11 | Same behaviour as web; "iOS app" check green; screenshots |
| T27 | security | done | Fix S2 (build shared-page pictures from `card_id`, not the owner's image URL) and W2 (extension updater trusts GitHub Pages) from SECURITY.md | Small PRs merged; SECURITY.md updated |
| T28 | uiux | todo | Design QA: check the screens shipped today against `docs/design/system.md` and fix the worst offenders on the website (small PRs) | At least 2 fixes merged with before/after shots |
| T29 | uiux | todo | Spec: Stock page hides results that are likely not really in stock. Hidden by default, a quiet "Show N hidden" toggle, a one-line reason on each hidden item, and a free way for viewers to report "not actually there" if one exists | `docs/design/stock-reliability.md` merged |
| T30 | web | todo | Stock reliability: use `server/src/stock/history.js` to score each store+product with real, explainable rules: same count for days and never selling down, flapping in and out every check, a count of 1 that never changes, stores whose "in stock" items keep vanishing within one check, and Best Buy "low stock" that lasts forever. Publish a flag, a score and a reason with each result, send no ntfy alerts for low-reliability results, and hide them on the website per T29 | Tests with sample histories for each rule; "Nearby stock" run green; screenshots |
| T31 | ios | todo | Stock tab: hide low-reliability results by default, show the reason, and add "Show hidden" (uses T30's data, per T29's spec) | "iOS app" check green; screenshots |
| T32 | web | done | Binders on the website, from `docs/design/binders.md`. Additive data only: existing cards go in a default binder; back up and test the migration | Schema + tests merged and applied; screenshots |
| T33 | ios | done | Binders in the app, from `docs/design/binders.md` (after T32's schema). SwiftData changes additive only | Build green; screenshots |
| T34 | web | done | Profit/loss on the website, from `docs/design/profit.md` | Build green; screenshots |
| T35 | ios | done | Profit/loss in the app, from `docs/design/profit.md` | Build green; screenshots |
| T36 | web | done | Sealed products on the website, from `docs/design/sealed.md` (real prices only) | Build green; screenshots |
| T37 | uiux | todo | Apply `docs/design/system.md` screen by screen on the website (Collection, card page, Stock, Deals); small PRs | Before/after shots per screen |
| T38 | web | done | **Web, do first (owner, 2026-12-25).** Sealed product page: save a daily market price for sealed products, then show the price chart (the shared chart) and the 7-day and 30-day change (`docs/design/sealed.md`). Real saved prices only: show nothing for a period we don't have yet | History test; build green; screenshots |
| T39 | web | done | **Web, second (owner).** Watch star on the sealed product page, using the existing watchlist | A watched box shows on the Watchlist with its price; screenshots |
| T40 | web | done | **Web, third (owner).** `Add to collection` for sealed products, with totals and the `Sealed` filter as in `docs/design/sealed.md`. No `holdings` change; existing cards must be untouched | Tests; build green; screenshots |

T38 to T40 shipped in #168. The owner asked for the chart, watch star and add to collection "on card pages". Card pages already have them, so these tasks are for sealed product pages.

## Checked against the code on 2026-12-25

The statuses above had drifted. Verified by reading the code, not the notes:

- T17/T18 CSV import and export are shipped on both: `web/src/lib/csv.ts`,
  `csvImport.ts`, the Settings entry, and `CSVImport.swift` / `CSVExport.swift`
  behind Collection → Import on the phone.
- T33 binders are shipped on the phone: `BinderChips` and `BinderSheet` in
  `CollectionBinders.swift`, used from `CollectionView`.
- T36 sealed: browsing is live at `/sealed`. The product page is still open as
  a pull request, so this one is genuinely part-done.
- Wishlist (T19/T25/T26) shipped under the name Watchlist, with price alerts
  in `PriceAlerts.tsx`, `PriceAlertsSection.swift` and `server/src/alerts.js`.

Two things on the Deals page are empty, for different reasons:

- Dips need ten days of history priced by the source we use now. That source
  started on 2026-12-18, so the first dips can appear about 2026-12-30. Nothing
  to fix; it fills itself.
- Live listings need eBay API credentials that are not set, so that filter can
  never fill. Either add them or drop the filter.

## Checked against the code and the live site on 2026-12-27

Four items were still open on the board after the work behind them had shipped.

- **T25, T26 (wishlist with price alerts)** — shipped under the name Watchlist on both
  the website and the phone, alerts included. The note further down this file already said so.
- **T27 (S2 and W2 from SECURITY.md)** — both fixed. S2: the website builds other people's card
  pictures from `card_id`, and on the phone `ImageURL.others` accepts a stored link only when it is
  on our card-image host and otherwise rebuilds it from the id. The gift and wishlist screens added
  today show no pictures at all, so they add no exposure. W2: the Pages token no longer survives
  checkout and reaches only the steps that push.
- **T36 (sealed on the website)** — browsing and the product page are both live;
  `/sealed/98560` shows Mysterious Treasures Booster Box at its market price.

Still genuinely open: T28 and T37 (design QA against `docs/design/system.md`), and T29, T30, T31
(stock reliability). The standing floor those three depend on starts producing data around
2026-12-29, ten days after the price source changed.
