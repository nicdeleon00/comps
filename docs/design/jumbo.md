# Jumbo cards

Task: T2. Owners after this spec: Web (server + website), iOS (app).

## The problem

Jumbo cards are the oversized copies of promo cards that come in boxes and collections (for example Charizard EX XY17 as a Jumbo).
People own them, and some are worth real money, but Comps treats them badly today:

1. **They look like normal cards.** A Jumbo shows up in search and the collection with nothing to say it's a Jumbo, so people add the wrong one and their value is wrong.
2. **Their names are messy.** TCGplayer names them like `Charizard EX - XY17 (XY Black Star Promos)`. We only strip the number when it's at the very end, so most Jumbo names keep the `- XY17` and the bracket.
3. **Some are missing.** 16 of the 346 Jumbo products have no number (`Mewtwo V-UNION`, `Shadow Lugia (Nintendo World Promo)`), and `mapProduct` drops any product without a number.
4. **The scanner can't pick one.** It always prefers the regular card (good), but there's no quick way to say "this one is the Jumbo".
5. **We show things we can't back up.** Graded prices, "should you grade it?" and eBay listings are built for regular-size cards. eBay listings that say "jumbo" are thrown out as junk, so a Jumbo card's listing panel would show regular-size copies.

What we have: TCGplayer group **1528 "Jumbo Cards"** (from TCGCSV, free). 283 of its 346 products have a real TCGplayer market price, almost all Holofoil.

## Rules (both platforms)

- **A card is a Jumbo** when its set name matches `/\bjumbo\b/i`. That covers group 1528 and any future Jumbo group. No database change and no change to the `Holding` model: a holding's `setName` is enough.
- **Jumbo is its own printing.** It is never merged into the regular card, never counted in the regular card's master set, and never used as a price for the regular card (or the other way round).
- **Prices:** only the real TCGplayer market price for that Jumbo product. If it has none, say `No price yet`. Never estimate a Jumbo price from the regular card.
- **Graded:** show a graded price only if a real source returns one for that Jumbo product. Otherwise hide graded prices (see Card page).

## Display name (server, used by web and iOS)

For cards in a Jumbo set, `mapProduct` makes the name like this:

| TCGplayer name | `name` | `origin` (new, optional) |
|---|---|---|
| `Charizard EX - XY17 (XY Black Star Promos)` | `Charizard EX` | `XY Black Star Promos` |
| `Dragonite EX - 74/111` | `Dragonite EX` | — |
| `Alakazam - 1/12 (Box Topper)` | `Alakazam` | `Box Topper` |
| `Shadow Lugia (Nintendo World Promo)` | `Shadow Lugia` | `Nintendo World Promo` |
| `Miraidon ex (Unnumbered)` | `Miraidon ex` | — |
| `Greninja V-UNION` | `Greninja V-UNION` | — |

Rule: drop ` - <number>` wherever it appears, then move a trailing `(...)` into `origin`. Drop `(Unnumbered)` entirely. Put `origin` in `ext` so nothing stored changes shape.

Jumbo products with no number are kept (only for Jumbo sets). Their number is empty, and the subtitle shows the set name alone.

## The Jumbo label

One small label, the same on every screen. It's grey, not red: red is kept for the Chinese "no market price" warning.

| | Web | iOS |
|---|---|---|
| Text | `JUMBO` | `JUMBO` |
| Next to a name | `<span class="badge jumbo">JUMBO</span>`: `.badge` plus `letter-spacing: 0.04em; font-weight: 700; color: var(--label); background: var(--fill)` | New `JumboLabel` in `Components.swift`, built like `ChineseLabel`: `.caption2.weight(.heavy)`, `.foregroundStyle(.primary)`, padding 5 × 1.5, `Color(.tertiarySystemFill)`, corner 4 |
| On art with no name beside it (grids, binder, master set tiles, scanner tray) | Corner tag at bottom left, 6 px in, like `.tr-badge` but `background: rgba(0,0,0,.62); color: #fff` | Same, as a `.jumboTag(_ on: Bool)` modifier next to `chineseBanner` |
| Screen reader | `aria-label="Jumbo card"` | `.accessibilityLabel("Jumbo card")` |

The label sits after the name and before any grade badge: `Charizard EX [JUMBO] [PSA 10]`. In rows, the name truncates first; the label never wraps or shrinks.

## Screen by screen

### Search (web palette and Search page, iOS Search tab)

- Jumbo cards appear in normal results with the label. Subtitle stays `cardLine`: `Jumbo Cards · XY17`.
- **Order:** when a Jumbo and a regular card share the base name and number, the regular card comes first. The Jumbo comes straight after it, not pages later.
- **The word "jumbo"** in a query is a filter, not a name word: `charizard jumbo` shows only Jumbo cards named Charizard. `jumbo` on its own lists the Jumbo set, newest first.
- No new filter chip. Adding one for a set this small is clutter.
- Empty: `charizard jumbo` with no hits shows the usual `No cards found.` with a second line: `No Jumbo version of that card yet.`

### Card page (web `CardPage.tsx`, iOS `CardDetailView.swift`)

On a **Jumbo card**:

- Title row: name, then the label. Under it the usual line, plus the origin when there is one: `Jumbo Cards · XY17 · from XY Black Star Promos`.
- Price header: the raw market price with its usual label `Market value, raw · Near Mint`. No change.
- Chart: raw line only. Hide the PSA 9 and PSA 10 series unless they have real points.
- Prices by grade: if there are no real graded prices, replace the block with one muted line: `No graded prices for Jumbo cards.`
- "Should you grade it?": hidden.
- Live eBay listings and Facebook Marketplace copies: hidden, with no placeholder (our listing filters drop Jumbo titles, so anything shown would be the wrong size).
- New link, under the price header: `Regular size: Charizard EX · XY Black Star Promos · $4.10 →`. It goes to the regular card with the same base name and number. Hide it if there is none.

On a **regular card that has a Jumbo version**:

- Same place: `Also a Jumbo card · $16.20 →` (or `Also a Jumbo card →` with no price). One line, `.row-meta` size on web, `.footnote` and `.secondary` on iOS, with a 44 pt tall tap area.
- If there are several (rare), link the newest.

### Scanner (iOS)

The scanner keeps preferring the regular card. Jumbo cards are the same shape, just bigger, so the outline finder doesn't need to change. The user tells us it's a Jumbo in two ways:

1. **Lock to a set** sheet: a fixed row under `Any set`:
   - Title `Jumbo cards`, subtitle `For oversized cards`, with the label on the right.
   - Locking it makes Jumbo matches win close calls, exactly like any locked set.
   - The scanner's lock button then reads `Jumbo`, and its accessibility label is `Locked to Jumbo cards`.
2. **Confirm and review sheets** (Single mode confirm, the **?** review in Continuous mode, the tray): when the match has a Jumbo version, show a two-choice segmented control under the match:
   - `Regular` | `Jumbo`. It starts on whatever the scanner matched.
   - Switching swaps the card and price at once and counts as "you picked a different match", so the scanner learns it.
   - No Jumbo version: no control (don't show a disabled one).

Binder mode: no change. Jumbos don't fit in binder pockets.

### Collection and History (web and iOS)

- Rows: label after the name. Grid tiles: corner tag.
- Value and gains: Jumbos count like any card, at their own price. A Jumbo with no price shows `No price yet` and counts as $0 in totals, like any unpriced card today.
- Holding editor: Jumbo holdings are raw only. Hide the grader and grade pickers and show `Jumbo cards are tracked raw.` in their place. If a synced holding already has a grade, keep it and show it (never drop data).
- "Fix this card" / swap match in History: the same `Regular` | `Jumbo` control as the scanner.
- No Jumbo filter in Collection for now.

### Sets and Master Sets

- The Jumbo Cards set stays in the Sets list where it is now, with the label beside its name.
- Master Sets: Jumbo Cards is a set of its own. A regular set's master set never lists Jumbo printings.

### Deals and Raw to Graded

- Raw to Graded: leave Jumbo cards out. There's no honest graded price for them.
- Dips and Low asks: Jumbos may appear (the prices are real), with the label.
- Live listings: leave Jumbos out (same reason as the card page).

### Chrome extension

No change. Marketplace titles with "jumbo" are still skipped: we can't tell which Jumbo a listing is from a title.

## Loading, empty and error

| State | What shows |
|---|---|
| Card page still loading the regular/Jumbo link | Nothing. The line appears when ready, no spinner and no layout jump (reserve no space; it sits below the fold of the header). |
| Jumbo with no price | `No price yet`, same as every other card. |
| Jumbo with no image | The usual typeset placeholder, plus the label next to the name. |
| Lookup for the other size fails | Hide the line. Don't show an error for an extra. |
| Scanner can't find a Jumbo version | No segmented control. |

## Spacing, sizes and colour

- Label to name gap: 6 px web (the `.row-title` gap), 6 pt iOS (`HStack(spacing: 6)`).
- Corner tag: 6 px from the bottom and left edges, radius 6 web / 5 pt iOS, 10.5 px / `.system(size: 10, weight: .heavy)` text. On tiles under 64 px wide, show `J` instead of `JUMBO` and keep the accessibility label.
- Contrast: `--label` on `--fill` is about 14.6:1 in light mode and passes in dark. (`--label-2` on `--fill` is only 4.4:1 in light mode, under AA, so don't use it here.) White on 62% black passes on any art.
- All new lines fit at 320 px. The "Also a Jumbo card" line truncates the name, never the price.
- Large text: iOS labels use text styles, so they grow with Dynamic Type. The segmented control stacks above the price at the largest sizes.

## Done when

- [ ] Server: Jumbo names come out as in the name table, `ext.origin` is set, and the 16 numberless Jumbo products are in the catalog. A test in `server/test` covers the six example names.
- [ ] Web and iOS show `JUMBO` next to Jumbo names in search, card page, collection, history, sets, deals; and the corner tag in grids.
- [ ] `charizard jumbo` returns only Jumbo cards; the regular card comes before its Jumbo in plain searches.
- [ ] Jumbo card pages hide grading advice and listings, and say `No graded prices for Jumbo cards.` when there are none.
- [ ] Regular ↔ Jumbo links work both ways on web and iOS.
- [ ] iOS: `Jumbo cards` row in Lock to a set; `Regular` | `Jumbo` control in confirm, review, tray and History fix.
- [ ] Raw to Graded and live listings exclude Jumbo cards.
- [ ] No change to `holdings`, `Holding` or `schema.sql`.
- [ ] Screenshots at 390 px and desktop, light and dark, attached to each PR.
