# One map of the app

Task: owner direction 2026-12-17, call 6. Owners after this spec: Web, iOS. Comes before Master Set values, Collectors + Trade and Sets.

## The problem

The website sidebar has 10 entries (Collection, Trade, Deals, Stock, Master Sets, Market, Collectors, History, Sets, Watchlist). The app has 5 tabs (Collection, Scan, Trade, Deals, Stock). So:

1. **Different places.** Master Sets, Sets, History, Collectors and Watchlist exist on the website and not as tabs in the app, or sit somewhere else.
2. **Overlap.** Trade and Collectors do the same job. Sets and Master Sets look the same. Market, Deals and Stock are three entries for one idea. Watchlist is a separate page for what is a filter on your cards.
3. **Different words** for the same thing on each platform.

## The five places

Same names, same order, same icons on the website sidebar and the app tab bar.

| # | Name | What's in it | Web path | iOS tab icon |
|---|---|---|---|---|
| 1 | **Collection** | Binders, value chart, profit/loss, the `Watching` filter, History, CSV import and export | `/` | `square.stack.3d.up.fill` |
| 2 | **Sets** | Every set. `Master set` is a mode on a set | `/sets` | `square.grid.2x2.fill` |
| 3 | **Market** | Sub-tabs: `Deals`, `Stock`, `Sealed`, `Prices` | `/market` | `chart.line.uptrend.xyaxis` |
| 4 | **Collectors** | Directory, profiles, trade lists, offers, messages | `/collectors` | `person.2.fill` |
| 5 | **Add** (web) / **Scan** (app) | Opens the add flow (web) or the camera (app). Never a page | button | `viewfinder` |

- On the website, `Add` is a button at the top of the sidebar (a prominent one, not a menu row). In the app, `Scan` is the middle tab, as today, so the tab order is Collection, Sets, **Scan**, Market, Collectors. The scan tab never shows a page; it opens the camera and returns to the previous tab.
- On phone-width web (under 768 px) the sidebar becomes the same bottom bar as the app, with the same icons and the add button in the middle.
- Settings and Account live in the avatar menu at the top right on both platforms, not in the five places.
- Unread offers and messages show a count badge on `Collectors`. A price drop or new deal on a watched card shows a dot on `Market`. No other badges.

## Where today's pages go

| Today | Becomes |
|---|---|
| Collection | Collection |
| History | Collection → `History` (a button in the header, next to `Import / Export`) |
| Watchlist | Collection → `Watching` filter chip. The alert settings open from the card's bell |
| Sets, Master Sets | Sets (see below) |
| Deals | Market → `Deals` |
| Stock | Market → `Stock` |
| Market (movers) | Market → `Prices` (the default sub-tab: movers and price lookup) |
| Sealed products (T36) | Market → `Sealed` |
| Collectors, Trade | Collectors (see below) |
| Grading (Raw to Graded) | Market → `Prices` → `Raw to graded` link row |

Old web paths keep working with a redirect: `/deals` → `/market/deals`, `/stock` → `/market/stock`, `/trade` → `/collectors/offers`, `/mastersets` → `/sets?mode=master`, `/history` → `/?view=history`, `/watchlist` → `/?filter=watching`. The app keeps its `comps://` links working the same way. Nobody's bookmark or shared link breaks.

## Sub-tabs

One component on both platforms: a segmented control under the page title, never more than 4 options, the same words on both. It remembers the last pick per place.

- **Market:** `Prices` `Deals` `Stock` `Sealed`.
- **Collectors:** `People` `My list` `Offers` (the three the Trade tab has today, with Messages inside each offer). A count badge on `Offers` for waiting replies.
- **Sets:** `All sets` `Master sets` (see below).

## Sets and Master Sets

One place. `Sets` lists all sets, newest first, with a search box and a game/series filter. Each row: logo, name, `42 of 198 owned` and a thin progress bar in `--accent`.

- Opening a set shows its cards. At the top, a segmented control: `Cards` | `Master set`.
- `Cards` is every card in the set (what you own is marked).
- `Master set` tracks every printing (normal, reverse holo, promos in the same set). Short line under it: `A master set is every card in the set, in every printing.`
- A set you track as a master set gets a `Master` badge in the list and appears under the `Master sets` sub-tab, which is the same list filtered to the ones you track.
- Values (owned value, missing cost, price on every slot) arrive with direction call 2, in the Master set mode. Real prices only; `Near Mint only` where that is all there is.

## Collectors and Trade

One place, `Collectors`. `People` is the directory. A profile shows their name, what they list and their trade list. `Make an offer` on a profile or on a card in their list opens the same offer sheet Trade uses today. `Offers` lists offers and their messages in one thread per offer. Existing offers, messages and trade lists carry over untouched; this only moves screens.

## Shared "how you do things" rules

These also go into `docs/design/system.md` under a new heading `How things work`.

1. **Every card opens the same card page**, from any list, search, set, offer or deal.
2. **Charts:** `docs/design/charts.md` everywhere, same range picker `1M` `3M` `6M` `1Y` `All`.
3. **Adding:** the one `Add` / `Scan` button. After adding, a toast `Added to <binder>` with `Undo` and `Change`.
4. **Selecting and moving:** `Select` in the page header turns on checkboxes; the bottom bar shows `Move to…`, and later `Delete`. Same on Collection, binders and a set's `Cards`.
5. **Words:** conditions are `Near Mint`, `Lightly Played`, `Moderately Played`, `Heavily Played`, `Damaged` in full, with `NM LP MP HP DMG` only in badges. Jumbo is `Jumbo`. When we only have the Near Mint price: `Near Mint price`. Never `N/A`; say `No price yet`.
6. **Back and titles:** the page title is the place or the card name. Inside a place, the back button says the place name.
7. **Empty states:** a one-line reason and one action, never just a blank.

## Build order (from the direction)

1. This spec, then add the section above to `system.md`.
2. Shared Chart on both platforms (`charts.md`).
3. Master Set values.
4. Collectors + Trade.
5. Sets and Master Sets.
6. Switch the navigation on both platforms in the same release, with the redirects. No data is moved or changed anywhere, so nobody loses cards. Deals rework still waits for the owner.

## Done when

- [ ] Website sidebar and app tab bar show the same five places, same names, order and icons.
- [ ] Every page in the table above is reachable in at most two taps from the bar, on both platforms.
- [ ] All old web paths redirect. `comps://` links still work.
- [ ] No page in the app or the site has a second entry point with another name.
- [ ] Phone-width web uses the bottom bar; no sideways scroll at 320–430 px, light and dark, large text.
- [ ] Offers, messages, trade lists, cards and binders are unchanged after the switch (tested with a copy of real data).
