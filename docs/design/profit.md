# Profit and loss

Task: T23. Owners after this spec: Web, iOS.

## The problem

1. **The gain line hides what it covers.** Collection shows `+$2,376 (+35%) all time`, but it only counts cards with a price paid. That's explained in a hover tooltip ("Across cards with a purchase price") that phones never show. With 10 of 28 cards priced, it reads as if it covers everything.
2. **Missing costs are a dead end.** Cards without a price paid show `—`, and there's no quick way to fill them in.
3. **"All time" is the wrong label.** It isn't a time range. It's value now against what you paid.
4. **No profit for a binder or a card page**, and nothing for cards you've sold.

## Words

- **Profit** (or **Loss** when negative) = value now − what you paid, only for copies with a price paid.
- **Paid** = the price paid each × quantity.
- **Covered** = how many copies have a price paid.
- Signed money with `signedMoney`, green or red. The percentage is profit ÷ paid, with 0 decimals at 10% and over and 1 decimal under 10%.

## Collection header (web and iOS)

Replace the gain line with:

`+$2,376 profit (+35%) on $6,735 paid`

and, under it, when not every copy has a price paid:

`Based on 18 of 28 cards. Add what you paid →`

- `Add what you paid →` opens the **fill-in list** (below). It's hidden when coverage is 100%.
- When no copy has a price paid, the profit line is hidden and only this shows: `Add what you paid to see your profit →`.
- When a binder is selected (`docs/design/binders.md`), all of this is for that binder.

## Fill-in list ("What you paid")

A sheet listing the copies with no price paid, most valuable first:

- Row: thumb, name, `cardLine`, then on the right a `MoneyInput` (`Paid each`, empty placeholder) and the market price under it in `--t-sub` (`Market $195.89`) for reference.
- Typing saves on blur. There's no Save button per row. Footer: `Done`. Toast on close: `Saved what you paid for 6 cards.`
- Top note: `Only you see this. Leave a card empty if you don't know.`
- Empty (all filled): `Every card has a price paid.`

## Rows

- List rows keep today's right column. Profit is signed and coloured, with `paid $X` under it. The `—` for no price paid becomes `Add paid` in `--accent` (button, 44 px tall), which opens the editor at the `Paid (each)` field.
- Sort `Gain` is renamed `Profit`. Cards with no price paid go last, as now.

## Card page

In the `In your collection` block, per holding: `Paid $1,800 · Profit +$255 (+14%)`. Without a price paid: `Add what you paid` (link).

## Sold cards (phase 2)

Phase 2 is specified here so phase 1 doesn't block it.

- `Mark as sold` in the holding editor asks for `Sold for (each)` and `Date`.
- The data is additive: nullable `sold_price` and `sold_at` on `holdings` / `Holding`, with the migration tested per the rules. A sold holding leaves the collection totals and moves to a `Sold` list.
- The header gets `Sold: +$420 profit on 12 cards` (realized), shown separately from the unsold profit and never mixed into it.

## Honesty rules

- Never fill in a missing price paid with the market price or anything else. Missing means missing.
- Profit uses the same value as the row: your own value if set, else market, else nothing. A copy with no value (Chinese with no own value, sealed with no market price) is left out of profit, and the coverage line counts it as not covered.
- Graded copies use the graded value they're shown at.

## Loading, empty, error, huge

| State | What shows |
|---|---|
| No cards | No profit line. |
| No price paid anywhere | `Add what you paid to see your profit →` |
| Partial | Profit line plus `Based on 18 of 28 cards. Add what you paid →` |
| Fill-in save fails offline | Saved locally, syncs later. No error. |
| 10,000 cards | Coverage and profit are worked out in the existing totals loop. The fill-in list is virtualised. |

## Done when

- [ ] The header reads `+$X profit (+Y%) on $Z paid`, with the coverage line and link, on web and iOS. There's no "all time" and no tooltip-only meaning.
- [ ] The fill-in list saves on blur and shows the toast with the count.
- [ ] Rows show `Add paid`, the sort is renamed `Profit`, and the card page shows profit per holding.
- [ ] Nothing ever fills in a missing price paid.
- [ ] Phase 2 (sold) is left for a later task and needs no change to phase 1's data.
- [ ] Screenshots at 390 px and desktop, light and dark, on a side branch.
