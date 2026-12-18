# Master Set values

Task: owner direction 2026-12-16, call 2. Owners after this spec: Web, iOS. Follows `navigation.md` (Master set is a mode on a set) and `conditions.md` (Near Mint wording).

## What exists today

Both platforms already show three numbers on a set (`You have`, `To complete`, `Full set`) and a missing cost on each slot. Gaps:

1. **The slot shows the cost of what's missing, or `Have`.** It never shows the card's own price, so you can't see what a card you own is worth, or what one printing costs.
2. **No label says these are Near Mint prices.** The numbers are the raw Near Mint market price (the catalog has no other). Nothing says so.
3. **`You have` is easy to misread.** It prices one of each printing you own at its Near Mint price. It is not your Collection value (which uses your condition, grade and copies). Nothing says that either.
4. **Unpriced printings are left out of the totals quietly.** iOS has a small note; the website only says it in the small line under `To complete`. `Full set` doesn't mention it at all.
5. **Names differ.** Web: `Your set's value`, `To complete`, `Full master set`. iOS: `You have`, `To complete`, `Master set`.

## The numbers

Same four, same names, same order, web and iOS. Header block of a set in `Master set` mode (and `Cards` mode, with `Cards` wording, see below).

| Label | What it is | Sub-line |
|---|---|---|
| `Set value` | Every printing in the set at its Near Mint price | `42 of 198 printings priced` only when some have no price, else `Near Mint prices` |
| `You own` | The printings you own, one each, at their Near Mint price | `31 of 198 printings` |
| `Missing` | Buying every printing you don't own, at Near Mint | `167 printings to go` (or `Complete` when none) |
| `Unpriced` | Printings with no price at all | Shown only when above 0: `12 printings have no price yet. They're not in these totals.` |

Rules:

- `Set value` = `You own` + `Missing` + nothing else. Unpriced printings add $0 to all three and are counted in the line above.
- Real prices only. Never fill a gap with a guess, an average or the price of another printing.
- A short caption under the block, always: `Near Mint prices. Your own copies aren't priced here: see Collection for what they're worth.` It is one line, `--t-sub`, `--label-2`.
- One-of-each mode (`base`, called `One of each` today): `Missing` uses the cheapest printing of each slot you have none of. `You own` uses your cheapest owned printing... **no.** Keep today's rule (the highest-priced owned printing), so a slot you finished with a holo isn't undervalued. Sub-line reads `Cheapest printing of each card.` Everything else is the same. If the owner wants this mode dropped, it is the first thing to cut: the `Cards` / `Master set` control in `navigation.md` replaces it. **Decision: drop the `One of each` toggle.** `Cards` mode on a set counts one slot per card using the same rule as today's `base`; `Master set` counts every printing. No extra toggle.
- Money is whole dollars in lists and sets, cents under $10 and in the slot sheet, `$12k` over $10,000 in tight places (`money()` and `Fmt.money` already do this).

Layout: three stat tiles in a row on desktop (`Set value`, `You own`, `Missing`), stacked as a two-column grid on phones with `Set value` spanning both. `Unpriced` is the muted line under them, not a tile. Tile: label `--t-caption` `--label-2`, number `--t-title` tabular, sub-line `--t-caption`. Same tile component as Collection's profit tiles (`StatTile` on iOS).

## Set rows (in the Sets list)

Row: logo, name, then:

- Line 2: `31 of 198 owned` · thin progress bar (`--accent`, full when complete).
- Right, top: `Missing` figure as `$1,240 to go`; `Complete` in `--up` when done.
- Right, bottom (`--label-2`): `You own $410`.
- No `Near Mint` on every row; the Sets header carries one caption: `Near Mint prices`.

Same on both platforms. When the set has no priced printings: right side shows `No prices yet`.

## A slot (one card in the set)

The tile or row for a card with its printings.

- Price line: **the price of the slot, always.** Bottom right shows:
  - owned slot: the price in `--label` with a small `Have` tag in `--up` to its left;
  - not owned: the price (the cheapest missing printing in `Cards` mode; the sum of missing printings in `Master set` mode, with the printing count if more than one: `$31 · 3 printings`);
  - no price: `No price yet` in `--label-2`.
- Printing chips under the card (`N`, `RH`, `PB`...) stay. Chips for owned printings are filled (`--accent`), missing are outlined.
- The old `Have`-only state goes away: a slot you own always shows its price.
- A tile whose every printing is owned gets the check badge, as today.

## The slot sheet (tap a slot)

One row per printing, in today's order: image-less label (`Reverse Holo`), price, an owned stepper.

- Row price: the Near Mint price, then `Near Mint` in `--label-2` right after it: `$4.20 · Near Mint`. No price: `No price yet`.
- Section footer: `Prices are Near Mint. If you own a played copy, Collection prices it by its condition when we have that price.`
- Adding a printing from this sheet creates a holding in `NM` (as today). The sheet doesn't offer a condition here: a played copy is edited from the card in Collection.

## Sorting and filters

Keep `Card number` and `Most to buy`. Add `Price: high to low` (the slot price above). Filters `All`, `Missing`, `Have` stay. `Missing` hides every complete slot.

## Chart

The set header has the set progress chart from `charts.md` (cards owned over time) below the tiles, hidden until there are 2 days of data. Not a price chart: no money is plotted here.

## Wording (both platforms)

| Where | Text |
|---|---|
| Caption | `Near Mint prices. Your own copies aren't priced here: see Collection for what they're worth.` |
| Complete set | `Complete` |
| Unpriced line | `12 printings have no price yet. They're not in these totals.` (`1 printing has` for one) |
| No price | `No price yet` (never `N/A`, never `$0`) |
| Master intro | `A master set is every card in the set, in every printing.` |
| Slot price, several missing | `$31 · 3 printings` |

## States

| State | What shows |
|---|---|
| Loading | The tile row and the grid as shimmer boxes at final size. |
| No catalog yet | `The card list isn't loaded.` and a `Try again` button. |
| Nothing owned | Tiles show `$0` for `You own`, `0 of 198 printings`. The grid still shows prices. |
| Complete | `Missing` shows `Complete` in `--up`; `Missing` filter says `Nothing missing. You have every card here.` |
| No prices at all | Tiles show `No prices yet`; the caption stays. |
| Offline | Use the last loaded catalog; the caption adds `Saved prices from Mar 4.` |

## Build notes

- Both clients already compute `value`, `toComplete`, `full`, `unpriced` (`web/src/lib/masterset.ts`, `ios/Comps/Services/MasterSets.swift`). Rename the labels, add `slotPrice(slot, mode)` next to `missingCost`, and change `SlotTile` / `slotRow` to show it. No server or schema change.
- Remove the `Segmented` `Count` toggle once Sets lands (`sets-and-master.md`). Until then keep it but call the options `Cards` and `Master set`.
- Share one test fixture: a set with 3 slots, one priced at `null`, one owned printing; assert the three totals and the unpriced line are the same on both.

## Done when

- [ ] Header shows `Set value`, `You own`, `Missing` and the caption on web and iOS, same numbers for the same data.
- [ ] Every slot shows a price (owned or missing) or `No price yet`.
- [ ] The Near Mint caption and the slot sheet footer are there.
- [ ] Unpriced printings are counted in one muted line and are in no total.
- [ ] No percent-of-Near-Mint or any invented price anywhere.
- [ ] Works at 320–430 px, light and dark, large text.
