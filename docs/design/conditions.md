# Condition prices

Task: T6. Owners after this spec: Web (server + website), iOS (app).

## The problem

People own played cards. Comps can store real prices for each condition: `cond` on each printing holds `{ LP, MP, HP, DMG }`, filled by `conditionsFrom` when PokemonPriceTracker returns them (T1 is checking that it does). The holding editors already use those prices. But:

1. **The card page never shows them.** You can't see what an LP copy is worth before you add it.
2. **The Near Mint label is uneven.** iOS says `Market value, raw · Near Mint`. The website says `Market value, raw`, which doesn't say which condition.
3. **Collection hides the fallback.** When a played copy has no price for its condition, it's valued at the Near Mint price. The holding editor says so, but the Collection list and its total don't.
4. **No date.** Condition prices come from a different lookup than the main price, at a different time, and we don't say when.

## Rules (both platforms)

- Only real prices. A condition with no price shows `No price`. It is never worked out from Near Mint: no percentages, no "about", no greyed-out guesses.
- **Valuing a copy whose condition has no price.** The source prices whatever it has listings for, so gaps are the rule, not the exception: of the 41,559 printings carrying any condition price, 17,713 (42.6%) have no Heavily Played one. Such a copy takes the nearest condition the source *does* publish, more worn first — a copy is never worth more than one in better condition, so stepping down can only understate, while stepping up overstates. Only when nothing worse is priced does it step up, and then to the closest. The number shown is always one the source published; nothing is scaled or interpolated.
  - Worked example, Shining Celebi (Neo Destiny, Unlimited Holo) on 27 Dec 2026: the source gives LP $598, MP $385.34, DMG $225 and no HP. A Heavily Played copy is valued at $225 from DMG. It used to be valued at the Near Mint $949.99.
  - The Collection row says which condition the price came from (`DMG price`) whenever that isn't the copy's own. `NM price` keeps its old meaning: nothing in the card's range is priced at all.
- The NM row is always the printing's raw market price (`price`), the same number as the big price at the top.
- Everything is per printing. Switching printing (Holo, Reverse…) switches the condition prices too.
- We show the gap to NM (`−22%`) only when both numbers are real. That's a fact about two real prices, not an estimate.

## Card page (web `CardPage.tsx`, iOS `CardDetailView.swift`)

### 1. Price label

Both platforms, under the printing picker:

- Raw series: `Market value, raw · Near Mint` (the website adds ` · Near Mint`).
- PSA series: unchanged (`PSA 9 value`, `PSA 10 value`).
- While scrubbing the chart: unchanged (the date).

### 2. New section: "Price by condition"

Where: right after the chart, before `Why it's flagged` and `Price by grade`. Condition matters to more people than grading does.

When: only when the printing has at least one real price for LP, MP, HP or DMG. Otherwise the section isn't there at all. The `· Near Mint` label already makes clear what the big price is.

Layout: the same bar rows as `Price by grade`, so the page has one way of showing a list of prices.

| | Web | iOS |
|---|---|---|
| Container | `<section class="section">` + `.section-head` with `<h2>Price by condition</h2>` | `VStack(alignment: .leading, spacing: 10)` with `Text("Price by condition").font(.title3.bold())`, same spacing as `ladder(_:_:)` |
| Right of the heading | `<span class="faint" style="font-size:13px">TCGplayer · {ago(condAt)}</span>` | `Text("TCGplayer · \(relative date)")`, `.footnote`, `.secondary` |
| Rows | `.ladder-chart` / `.lrow`: `lname`, `lbar`, `lval`, `lmul` | `HStack(spacing: 10)`: label 74 pt wide, bar 12 pt tall, value 84 pt wide, then gap |
| NM bar | `class="raw"` (the grey bar) | `Color.secondary.opacity(0.5)` |
| Other bars | Default accent bar | `Color.accentColor.opacity(0.85)` |
| Gap column (`lmul`) | `−22%` in `.faint`. Empty on the NM row | Same text, `.footnote`, `.secondary`, after the value |

Rows always appear in this order, all five, so the list doesn't jump around between cards:

| Row label | Value |
|---|---|
| `Near Mint` | `price` |
| `Lightly Played` | `cond.LP` |
| `Moderately Played` | `cond.MP` |
| `Heavily Played` | `cond.HP` |
| `Damaged` | `cond.DMG` |

A row with no price: no bar, and `No price` in `.faint` / `.tertiary` in the value column. Bars are scaled to the highest real price in the list, so an LP price above NM (it happens with thin sales) just shows a longer bar. Never re-sort or hide it.

At 320 px, `Moderately Played` is the widest label. On web give `.lname` `min-width: 0` with an ellipsis, and use the short codes (`NM`, `LP`, `MP`, `HP`, `DMG`) under 360 px with `title` set to the full name. On iOS use the short codes when `dynamicTypeSize >= .accessibility1`, with `.accessibilityLabel` set to the full name.

Screen reader, per row: `Lightly Played, 18 dollars 40` or `Damaged, no price`.

### 3. Date (`condAt`)

The server adds `condAt` (ms) to each printing in the card detail, taken from the PPT quote's `fetchedAt`. No schema change: it's already in the stored quote data. If it's missing, show just `TCGplayer`.

## Holding editor (web `HoldingSheet.tsx`, iOS `HoldingEditor.swift`)

This already behaves correctly. Two wording fixes so it matches the card page:

- The condition picker stays `NM LP MP HP DMG`.
- When a played condition has no price, the value line reads `Near Mint price $24.10`. Both platforms already do this.
- When it has a real price: `Est. value $18.40`. The website already says this. iOS says `Est. $18.40`: change it to `Est. value` (`HoldingEditor.swift`, the value line).

## Collection (web `Collection.tsx`, iOS `CollectionView.swift`)

- **Rows:** a played copy valued at a real condition price shows its badge `Raw · LP` (unchanged). A played copy valued at the NM fallback shows the same badge, plus a faint `NM price` under the value (web `.row-meta`, iOS `.caption2` `.secondary`). NM copies and graded copies: no extra text.
- **Total:** if any played copy is valued at the NM fallback, show one muted line under the collection value: `3 played cards are valued at Near Mint. There's no price for their condition yet.` Use `1 played card is` for one. Hide the line when the count is 0.
- Grid tiles: no change (too small to say it well).

## Search, Deals, Sets, Master Sets

No change. Lists show the NM market price, which is what people compare. Deals keep running on NM prices.

## Loading, empty and error

| State | What shows |
|---|---|
| Card detail loading | The existing skeleton. The condition section is part of the same response, so it has no loading state of its own. |
| No played-condition prices | No section. Label reads `Market value, raw · Near Mint`. |
| NM price missing but LP etc. present | NM row reads `No price`; the other rows show normally. The big price shows `No price yet` as today. |
| `condAt` missing | Heading note reads `TCGplayer`. |
| Card detail fails | Existing error. Nothing new. |

## Done when

- [ ] Website price label reads `Market value, raw · Near Mint`, matching iOS.
- [ ] "Price by condition" shows on both platforms with the five rows in order, only when a real LP/MP/HP/DMG price exists, and updates when the printing changes.
- [ ] Missing conditions read `No price`. Nothing is worked out from NM.
- [ ] `condAt` comes through and shows as `TCGplayer · 3d ago` / `TCGplayer · 3 days ago`.
- [ ] Collection rows show `NM price` for played copies on the fallback, and the total shows the "valued at Near Mint" line with the right count.
- [ ] Works at 320 px with no sideways scroll, in light and dark, and at the largest text size.
- [ ] Screenshots at 390 px and desktop, light and dark, for a card with condition prices and one without.
