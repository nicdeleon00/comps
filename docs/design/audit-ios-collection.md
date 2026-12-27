# Audit: the iPhone Collection screen, first view

Flow: open the app → Collection tab, before scrolling. Checked against the `screenshots` branch (`collection.png`, `collection-grid.png`, `collection-dark.png`, at 402 × 874 pt, from 2026-12-14). Owner of the fixes: iOS.

## 1. Your cards start below the fold

Before scrolling, the screen shows the title, a search field, the value, the gain line, a 160 pt chart, the range picker, three stat tiles and the filter bar. That leaves room for **one list row** (`collection.png`), or a third of one grid row (`collection-grid.png`). The cards are what people open the tab for.

**Change** (`CollectionHeader` in `CollectionView.swift`):

- Chart height goes to **120 pt** — the inside-a-card height in `docs/design/charts.md`, and the same as the website's header chart, so the two match. The range picker (`1M 3M 6M 1Y`) stays under it. (The audit was written against a 160 pt chart; it had been on `PriceChart`'s 200 pt default since #110, so the saving is larger than this section assumed.)
- Replace the three `StatTile`s with one line under the gain line, in `.footnote` `.secondary`, `.monospacedDigit()`:
  `28 cards · 18 unique · 2 graded`
  Leave out the graded part when it's 0. At accessibility text sizes the line wraps (no `AdaptiveStack` needed).
- Spacing: 12 pt from the gain line to the counts line, 8 pt from the counts line to the chart.

Done when: the 402 pt screenshot shows at least **three list rows**, or **one full grid row**, with no scrolling. Check this against T13's `collection-ax` shot as well.

## 2. Two search boxes that search different things

The top bar has a magnifying glass (search **all cards**) and, right under the title, a `Search your cards` field (search **only your collection**). Both look like search, and both sit in the top quarter of the screen. People type a card they don't own into the field, get nothing, and think it's missing from Comps.

**Change:**

- Keep the `Search your cards` field. It's the one that belongs to this screen.
- When it finds no match, the empty state (today `ContentUnavailableView.search(text:)`) offers the other search. Title `Not in your collection`, then a button `Search all cards for "<query>"` that opens the catalog search with the text already filled in.
- Change the top-bar magnifying glass's accessibility label from `Search cards` to `Search all cards` (`TopBar.swift`), so the two are easy to tell apart. Leave its position alone, because it's the same on every tab.

## 3. The left icons are a guessing game

Top left are three icon-only buttons: `clock.arrow.circlepath` (History), `checklist` (Master Sets) and `square.and.arrow.up` (Share). The checklist icon doesn't say "Master Sets" to anyone, and three unlabelled icons next to each other read as clutter.

**Change:**

- Keep **History** as an icon (it's the most used), and keep **Share** as an icon (the share symbol is universal).
- Move **Master Sets** off the toolbar into the header, as a row under the counts line: `Master Sets` with `chevron.right`, `.subheadline`, 44 pt tall, the whole row tappable. Then it has a name, and the toolbar keeps two icons.

## Smaller things to fix while there

- **Number format:** rows show `Evolving Skies · #215`, but the website and Search show `215/203`. `Holding.subtitle` always adds `#`. Use `number/total` when the total is known, like `CardSummary.subtitle`. If `Holding` doesn't store the total, look it up in the catalog when drawing the row. Don't add a stored property for this.
- **Long names:** `Umbreon VMAX (Alternate Art Secret)` is cut to `Umbreon VMAX (Alter…`. In list rows allow 2 lines for the name (`lineLimit(2)`) at normal sizes. The row grows a little, but the name is the main thing in the row.

## Done when

- [ ] At least three list rows (or one full grid row) are visible on the 402 pt `collection` screenshot without scrolling, in light and dark.
- [ ] Counts show as one line: `28 cards · 18 unique · 2 graded`.
- [ ] A search with no matches in the collection offers `Search all cards for "…"`, and the top-bar magnifying glass reads `Search all cards`.
- [ ] Master Sets is a labelled row in the header, and the toolbar's left side has two icons.
- [ ] Row numbers read `215/203` where the set size is known. Names wrap to 2 lines.
- [ ] Before and after screenshots, including the largest text size.
