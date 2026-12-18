# Chart audit: what still isn't the one chart

Task: owner direction 2026-12-16, call 1, second half ("then replace the odd ones out"). Owners: Web, iOS. Reads against `charts.md`. Checked on `main` after #100 (web shared chart) and #102 (iOS `PriceChart`).

## Where we are

| Screen | Web | iOS |
|---|---|---|
| Card page | Shared `AreaChart`. Own `RANGES` list, no `All` | Own inline chart (`CardDetailView.chart`), not `PriceChart` |
| Collection header | Shared `AreaChart`. Own inline range options, no `All` | Own inline chart (`CollectionView.chart`), not `PriceChart` |
| Binder value | No chart | No chart |
| Profit / loss | No chart | No chart |
| Set progress | No chart | No chart |
| Stock (store, product) | Own `StepChart` SVG | Own `ProductChart` (`LineMark` / `AreaMark`) |
| Row sparklines | Shared `Spark` | None (nothing needed) |

`PriceChart` and `ChartRange` exist on iOS but no screen uses them yet. The web `RANGES` export exists in `Chart.tsx` but the two pages ignore it.

## The odd ones, in the order to fix them

1. **iOS card page and Collection** use their own chart code: the same look by luck, but not the same states, selection readout, end dot, or the `All` range. Swap both to `PriceChart` + `ChartRange`. Delete the two inline builders. This is the biggest visible gap, because the app's two main screens are the ones that differ from the website.
2. **Web range pickers.** `CardPage.tsx` and `Collection.tsx` each define a `1M 3M 6M 1Y` list. Replace with the shared `RANGES` from `Chart.tsx`, which adds `All` and hides ranges there isn't data for. Move the `Raw / PSA 9 / PSA 10` picker above the chart (`charts.md`, range picker).
3. **Stock, both platforms.** Stepped line, accent colour, `1D 7D 30D`, same axes, grid, readout and states. Web: replace `StepChart` with `AreaChart step`. iOS: build the stock chart on `PriceChart` with a `step` option. Today web draws it stretched (`preserveAspectRatio="none"`, so the line weight and any text distort), and iOS draws it with its own axes.
4. **Charts that don't exist yet** (new work, not replacements; follow `charts.md` screen by screen):
   - Binder value, in the binder header (needs the binder chart note from `binders.md`: `Based on the cards in this binder today.`)
   - Profit / loss (`profit.md`): profit over time, with `Based on 18 of 28 cards.`
   - Set progress (`masterset-values.md` and `sets-and-master.md`): cards owned over time, accent colour, hidden until 2 days of data.

## What to check on every swap

- [ ] Straight segments, no curve smoothing, on web and iOS.
- [ ] End dot, three y marks, three x labels (the Collection header on iOS used to hide its x axis).
- [ ] Selecting a day changes the big number and shows the date under it.
- [ ] Loading shimmer, `Not enough history yet.`, `Nothing in this range.` and the error state.
- [ ] Range choice remembered per chart kind (card, collection, stock), not per screen.
- [ ] `aria-label` / `accessibilityLabel` text from `charts.md`.

## Done when

- [ ] No screen draws its own chart: iOS card page, Collection and Stock use `PriceChart`; web Stock uses `AreaChart`.
- [ ] One range list on each platform; `All` shows on card page and Collection.
- [ ] Binder, profit/loss and set progress charts exist, in that order of build.
- [ ] 390 px screenshots of the same sample data match between web and iOS.
