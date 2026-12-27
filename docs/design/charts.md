# One chart style

Task: owner direction 2026-12-16, call 1. Owners after this spec: Web, iOS.
Uses the tokens in `docs/design/system.md`.

## The problem

The same kind of chart looks and behaves differently on each screen and platform:

1. **Different look.** Web draws a flat 10% fill and 4 price marks. iOS draws a fading gradient and 3 marks. The y-padding is 12% on the card page and 15% on Collection. Collection on iOS curves the line; the card page on iOS doesn't.
2. **Different controls.** Web card page and Collection both show `1M 3M 6M 1Y`, but the card page keeps a series picker next to it and the order changes. iOS Collection hides the date axis; every other chart shows it.
3. **Different readout.** Web shows a floating tip with value and date. iOS only draws a line, and the number is read somewhere else.
4. **Odd ones out.** Stock draws its own step chart (`StepChart`, `ProductChart`). Set progress and binder value have no chart at all.
5. **Empty and loading** are a grey box on web and nothing on iOS.

## The chart (every chart, web and iOS)

One value over time. Used for: card price history, collection value, binder value, profit/loss, set progress (cards owned over time).

| Part | Rule |
|---|---|
| Line | 2 pt, round caps and joins, straight segments between days (no curve smoothing: it invents prices between days). |
| Colour | Green (`--up` / `Color.up`) when the last point is at or above the first, red (`--down` / `Color.down`) when below. Neutral `--accent` only for set progress (it isn't money). |
| Fill | Under the line down to the bottom of the plot. A fade from 20% of the line colour at the line to 0% at the bottom. Same on web (SVG `linearGradient`) and iOS. |
| Y axis | On the right, 3 marks, `--t-caption` / `.caption2`, `--label-2`. Whole dollars at $10 and over, cents under $10, `$12k` style over $10,000. The range is the low and high of the shown points plus 12% padding. |
| X axis | 3 labels: first, middle, last. `Mar 4` within 10 months, `Mar 2025` beyond that. Always shown, including on the Collection header. |
| Grid | Hairlines at the y marks only, `--chart-grid` / `.quaternary`. No vertical lines. |
| End dot | A 9 pt dot in the line colour with a 2 pt surface ring, on the last point, while nothing is selected. |
| Height | 200 pt on phones and 240 pt on desktop when the chart **is** the page's subject: the card page. **120 pt** when it sits inside something else — a row, or the Collection and binder header card, where the subject of the page is the cards below it. The header chart was 220 on the website and 200 then 112 on iOS before this was written down; one number, both platforms. |
| Sparkline | Line only, no axes, no fill, 1.5 pt, 64 × 24. Colour as above. |

### Range picker

One segmented control under the chart, the same options and order everywhere: `1M` `3M` `6M` `1Y` `All`.

- Default is `3M`. Remember the last choice per chart kind, not per screen.
- `All` shows from the first point we have. Hide a range when we have less data than it needs (don't show `1Y` for a card with 40 days).
- A second control (the card page's `Raw / PSA 9 / PSA 10`) sits **above** the chart, left-aligned, so the range picker stays in the same place on every page.

### Selecting a point

- Press and drag (touch) or hover (mouse) moves a vertical line that snaps to the nearest day. Arrow keys do the same on web.
- Readout: the big number at the top of the block changes to the selected day's value, and a small line under it reads `Mar 4, 2026`. The change pill shows the change from the start of the range to the selected day.
- On web the floating tip stays too, with the value on the first line and the date on the second. On iOS there is no floating tip: the readout above is enough and the finger doesn't cover it.
- Let go: everything snaps back to the latest value and range change.
- iOS gives a light selection tick on each new day. Respect reduced motion: no draw-in animation, a plain fade.

### States

| State | What shows |
|---|---|
| Loading | The same box at the same height with the shimmer. No spinner. |
| Empty (fewer than 2 points) | The same box with `Not enough history yet.` and under it, in `--t-sub`: `The chart fills in as prices are saved.` |
| One range empty | If the picked range has under 2 points but others have more, show `Nothing in this range.` and keep the picker usable. |
| Error | `Couldn't load the chart.` and a `Try again` text button. |
| Accessibility | Web: `role="img"` with `aria-label` `<what> over <range>: from $X to $Y`. iOS: the same text as `accessibilityLabel` and `accessibilityValue`. Keyboard and VoiceOver can step through days. |

## Screen by screen

1. **Card page** (web, iOS): the chart above. Series picker above it. The big price is the readout. Change pill: `+4.2%` with `in 3M` (use the range label; on web today it says `7 days` or `in range`, drop both).
2. **Collection header** (web, iOS): chart above at the inside-a-card height (120), `Value` big number is the readout. It is 120 and not 200 because the page is there to show your cards: a header that fills the screen means the first card starts below the fold, which is what sent this to the owner to decide. Under the picker, the profit line from `docs/design/profit.md`. iOS: show the x axis (today it's hidden) and drop the stat-tile row's own mini charts if any.
3. **Binder** (`docs/design/binders.md`): same chart in the binder header, 120 like Collection — stated outright rather than inherited, so changing one doesn't silently move the other. The value is the binder's value.
4. **Profit/loss**: the chart plots profit over time (value minus paid) in green or red by sign of the last point. Only covered cards count; the line under the chart says `Based on 18 of 28 cards.`
5. **Set progress** (Sets and Master Sets): `Cards owned` over time, accent colour, y axis in whole numbers with `of 198` as the top label. Hidden until there are 2 days of data.
6. **Stock** (store and product history): keeps its step shape, because the count changes in jumps, but uses the same axes, grid, colours (accent, not green/red), range picker (`1D` `7D` `30D`, the only exception), selection readout and states. It's a stepped line with no fill under it.

## Build notes

- Web: one `AreaChart` in `web/src/components/Chart.tsx`, with props `points`, `tone`, `range`, `height`, `step` (for Stock), `format`, `label`. Replace `StepChart` in `Stock.tsx`. Delete the inline `Segmented` range arrays in `CardPage.tsx` and `Collection.tsx`: use one `RANGES` export from `Chart.tsx`.
- iOS: one `PriceChart` view in `Components.swift` taking `[Point]`, `tone`, `kind`, `height`, `selection` binding. Replace the chart builders in `CardDetailView`, `CollectionView` and `StockStoreView`'s `ProductChart`. Put the range options in one `ChartRange` enum.
- Do it in two small PRs per platform: shared component first, then swap the screens. Use the same sample data on both so screenshots can be compared side by side.

## Done when

- [ ] One chart component on web and one on iOS, and no other chart code in the screens.
- [ ] Same line, fill, axes, grid, end dot and heights on web and iOS (compare 390 px screenshots).
- [ ] Same range picker (`1M` `3M` `6M` `1Y` `All`) on card page, Collection, binders and profit/loss.
- [ ] Selecting a point updates the big number and date on both platforms.
- [ ] Loading, empty, one-range-empty and error states match the table.
- [ ] No curve smoothing anywhere; no chart without an x axis.
- [ ] Works at 320–430 px, in light and dark, with large text and reduced motion.
