# Sealed products

Task: T22. Owners after this spec: Web (server + website), iOS (app).

## The problem

Many collectors hold sealed product (booster boxes, Elite Trainer Boxes, tins, blisters) and it's often most of their value. Comps throws it away: `mapProduct` returns `null` for any product without a card number, which is exactly what sealed products are. So you can't search, add or value a booster box.

The data is already free. TCGCSV lists sealed products in the same set groups, with real TCGplayer prices. Surging Sparks, for example, has 37 sealed products, including Booster Box $306.78, Elite Trainer Box $131.59, Booster Pack $9.00 and Build & Battle Box Display (no market price, lowest ask $635).

## Decisions

- **Sealed is its own kind of item, not a card.** Products from TCGCSV with no `Number` in a Pokémon set group are stored as `kind: 'sealed'`. Their ids stay `tcg:<productId>`, so holdings, sync and the watchlist work unchanged.
  - No `holdings` change: a sealed holding is a holding whose `card_id` is a sealed product.
  - Condition is always `Sealed`. There's no grading and no printing picker.
- **Product type from the name**, in this order (first match wins), shown as a small label:
  - `Booster Box`
  - `Elite Trainer Box` (any "Elite Trainer Box", including Pokémon Center exclusives)
  - `Booster Bundle`
  - `Booster Pack` (also "Sleeved Booster Pack")
  - `Blister`
  - `Tin`
  - `Collection Box` ("Collection", "Premium Collection", "Box Set")
  - `Build & Battle`
  - `Case` (any name ending in "Case")
  - `Display` (any name ending in "Display")
  - anything else: `Sealed`
- **Leave out things that aren't sealed product to collect:** code cards, sleeves, deck boxes, playmats, binders and other accessories (names matching the listing filter's accessory words), and Japanese sealed until Japanese prices are in.
- **Honest prices.** Value is the TCGplayer **market price** only. A product with only asks shows `No market price · lowest ask $635`, and it doesn't count toward collection value. The total says so (below). Never a price worked out from packs × pack price.

## Search (web palette, iOS Search)

- Sealed products appear in search results, after cards with the same score.
- Typing a type word filters: `surging sparks etb`, `booster box`, `151 tin`. `etb` is an alias for Elite Trainer Box, and `bb` and `booster box` match Booster Box.
- Row: product image (the 63:88 thumb frame becomes a square for sealed, the image `contain`ed on `--fill-2`), name without the set prefix when the set is shown (`Elite Trainer Box`), and subtitle `Surging Sparks · Sealed`. The right side shows the market price, or `No market price`.
- A chip row at the top of the full Search page: `Cards` · `Sealed`. Default `Cards`. In the palette, there are no chips: mixed results with the `Sealed` label.

## Product page (card page layout, adjusted)

- Image: square frame, `object-fit: contain`, no holo tilt.
- Title: `Surging Sparks Elite Trainer Box`, then a type label (`.badge`) `Elite Trainer Box`.
- Price block: `Market value · Sealed`, the big price, 7-day and 30-day change, and `lowest ask $114.99 · updated 3 hr ago`.
- Chart: the market-price history (same component).
- Hidden: printing picker, price by grade, condition prices, "Should you grade it?" and eBay graded links.
- Kept: watch star, `Add to collection`, Sources (TCGplayer only).

## Collection

- Sealed holdings list with cards, with a type label (`Booster Box`) where the grade badge goes. Filter chips become `All · Raw · Graded · Sealed`.
- Header tiles: `Cards` counts singles only, and a new tile `Sealed` with the count appears when there is any.
- The total includes sealed at market price. If any sealed item has no market price, one muted line under the value reads: `2 sealed items have no market price and aren't counted.`
- Add/edit sheet for sealed: no Language, no Condition (fixed to `Sealed`), no grading. Quantity, `Paid (each)`, `Acquired` and Notes stay.

## iPhone app

The same rules, using `CardRow` with a square image, `Sealed` in the subtitle and the type label. The scanner ignores sealed (it reads cards). Sealed is added from Search.

## Loading, empty, error, huge

| State | What shows |
|---|---|
| `Sealed` chip with no results | `No sealed products match. Try the set name and a type, like "151 booster box".` |
| Product with no image | Square placeholder on `--fill-2` with the type label centred, in `--label-2`. |
| No market price | `No market price` (rows) and `No market price · lowest ask $X` (page). Not counted in totals. |
| 500+ sealed holdings | Same list virtualisation as cards. The totals pass counts sealed in the same loop. |

## Done when

- [ ] Server keeps sealed products (minus accessories and code cards) as `kind: 'sealed'` with a `sealedType`, with tests for the type rules on the Surging Sparks names above.
- [ ] Search finds `surging sparks etb` and `booster box`, and the `Cards · Sealed` chips work.
- [ ] The product page hides grading, printings and conditions, and shows market price, lowest ask and age.
- [ ] Collection counts sealed at market price, excludes items with no market price, and shows the exact note.
- [ ] No `holdings` or `Holding` change.
- [ ] Screenshots at 390 px and desktop, light and dark, on a side branch.
