# Audit: checking a price on the website card page

> Partly superseded (2026-12-21): the Cardmarket (EU) and PriceCharting rows, and the `€1 = $1.075` note, are gone with those price sources. The Open TCG API is the only source, so the Sources section lists it alone. The rest of this audit still applies.

Flow: search a card → open its page → read the price, the grading block and the sources.
Checked on the live site at 390 px (Umbreon VMAX 215/203, 2026-12-15). Owner of the fixes: Web.

## 1. Sources show code names, not words

The **Sources** panel prints the raw field names: `avg1`, `avg7`, `avg sell`, `grade 95`, `psa10`, `bgs10`, `grade 9`, `direct low`. They're inconsistent (`grade 9` next to `psa10`) and mean nothing to most people. The source names don't say when each price was taken either, though the API sends `updatedAt`.

**Change** (`CardPage.tsx`, Sources section): use a fixed label list. Show only the keys below, in this order, and skip unknown keys.

| Source | Key → label |
|---|---|
| TCGplayer | `market` → `Market` · `low` → `Lowest ask` · `directLow` → `Lowest Direct ask` · `mid` → `Middle ask` · `high` → `Highest ask` |
| Cardmarket (EU) | `trend` → `Trend` · `avgSell` → `Average sale` · `avg1` → `1-day average` · `avg7` → `7-day average` · `avg30` → `30-day average` · `low` → `Lowest ask (any condition)` |
| PokemonPriceTracker (graded) | `psa10` → `PSA 10` · `g95` → `9.5` · `g9` → `9` · `g8` → `8` · `g7` → `7` · `bgs10` → `BGS 10` · `cgc10` → `CGC 10` · `sgc10` → `SGC 10` · `volume` → `Sales a year` |

- For the graded source, `9.5` / `9` / `8` / `7` are grades from any grader, as the data comes. The heading becomes `PokemonPriceTracker (graded sales)`, so a bare number reads as a grade.
- Under each source name, in `.faint` 12.5 px: `updated 3 hr ago` (`ago(s.updatedAt)`).
- The section note `EUR at 1.075` becomes `€1 = $1.075`.

## 2. "You net" is red for amounts that are positive

In **Should you grade it?**, the outcome table shows `You net $1,675` in red for a PSA 9. The money is positive, but it's red because it's below what you'd pay. A red positive number reads like an error.

**Change** (`GradingCalc` in `CardPage.tsx`):

- Rename the last column from `You net` to `Profit`.
- Show the signed money `o.net - ev.cost`, so `−$410` in red and `+$864` in green. Use `signedMoney`, which already prints the `+` and `−`.
- `Sells for` stays as it is.

## 3. The big price doesn't say when it's from

`$2,055` sits under `Market value, raw`, with `High confidence · 3 sources · lowest ask $1,649` below it. Nothing says when it was checked. The sidebar's `Prices 2 hr ago` isn't visible on phones. Our standard is that every price says what it is, which condition, and from when.

**Change** (price block):

- Label: `Market value, raw · Near Mint` (as in `docs/design/conditions.md`).
- Confidence line: add `· updated 2 hr ago` at the end, using the newest `updatedAt` among the printing's sources, or `status.exportedAt` if there are none. At 320 px the line may wrap to two lines. Don't truncate it.

## Done when

- [ ] Sources use only the labels above, each source shows `updated … ago`, and the note reads `€1 = $1.075`.
- [ ] The grading table's last column is `Profit`, with signed, coloured amounts.
- [ ] The price block says `Market value, raw · Near Mint` and ends its info line with `updated … ago`.
- [ ] Screenshots at 320 px, 390 px and desktop, in light and dark.
