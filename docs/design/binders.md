# Binders

Task: T21. Owners after this spec: Web, iOS, Security (schema review).

## The problem

Everything you own sits in one pile. Collectors think in groups: "PC" (personal collection), "Trade binder", "For sale", "Graded slabs", or a binder per set. Today the only grouping is the Raw/Graded filter. You can't see what the trade binder is worth, or move ten cards out of it after a show.

## Decisions

- **Name: "Binder".** That's what collectors call a group of cards, and we already say "binder page" in the scanner. A binder is a named group of holdings. Physical binders are just one use of it.
- **A holding is in exactly one binder.** No overlaps, so totals always add up: the sum of the binders is the collection.
- **The default binder is "Main".** Every existing card is in it, and it can be renamed but not deleted. Cards whose binder is empty or unknown count as Main, so nothing is ever orphaned.
- **Data is additive only (hard rule 1):**
  - `holdings` gets one new nullable column `binder_id uuid` (no default, no foreign key that could block sync), added in `schema.sql` with `add column if not exists`.
  - `Holding` (SwiftData) gets `var binderID: UUID? = nil`.
  - The list of binders (`id`, `name`, `createdAt`, `order`) lives in `user_data.settings.binders`. It's small: names only, under 1 KB for 50 binders.
  - The migration is tested in `store-test.yml` / `ios/test`, as the rules ask.
- **Older apps must not erase binders.** `upsert_holdings` changes `binder_id` only when the device sends the key (`case when x.e ? 'binder_id' then nullif(x.e->>'binder_id', '')::uuid else h.binder_id end`), the same rule as `language` and `custom_value`. Otherwise a save from an app version without binders would set it back to null and quietly empty the binders.
- **Deleting a binder never deletes cards.** Its cards move to Main. The confirm says so.
- **At most 50 binders.** Names are 1–40 characters.

## Website (`Collection.tsx`)

### Binder switcher

At the top of Collection, above the value: a scrolling chip row (`.chips.scroll-chips`):

`All · Main · Trade binder · Graded · + New binder`

- `All` is selected by default, and the choice is remembered per browser.
- Each chip shows the name only. Counts and values live in the header, not the chips, so the row stays calm.
- `+ New binder` is a plain chip with `IconPlus`.

### Header when a binder is selected

- Title stays `Collection`. The value label becomes `Trade binder value`.
- Value, the week change, the chart and the stat tiles are all for that binder. The chart uses each card's price history for cards in that binder now. We don't have a past binder history, so the chart note says `Based on the cards in this binder today.`
- A `⋯` button right of the label (`aria-label="Binder options"`) opens a menu: `Rename`, `Delete binder`. Main shows only `Rename`.

### Moving cards

- **One card:** the add/edit sheet gets a `Binder` field (a `select`, default: the binder you're viewing, or Main from All).
- **Many cards:** `Select` button in the list toolbar. Rows get checkboxes, and a bottom bar shows `3 selected · Move to… · Cancel`. `Move to…` lists the binders and `New binder…`. Toast: `Moved 3 cards to Trade binder.`
- **Adding from anywhere** (search, card page) goes to the binder you last viewed, or Main.

### Create, rename, delete

- New / Rename: a small sheet with one field `Name`, placeholder `Trade binder`, and the buttons `Cancel` / `Save`. Error for an empty name: `Give it a name.` Duplicate: `You already have a binder with that name.`
- Delete: `confirm` text `Delete "Trade binder"? Its 24 cards move to Main.` Toast: `Deleted Trade binder. 24 cards moved to Main.`

## iPhone app (`CollectionView.swift`)

- The same chips as a `ChipBar` above the header: `All`, then binders, then a `plus` chip (`accessibilityLabel("New binder")`).
- Header, chart and tiles follow the selected binder, with the same label and note as the web.
- Long-press a binder chip for `Rename` / `Delete binder`.
- Multi-select: `EditButton`-style `Select` in the list toolbar, then a bottom toolbar with `Move to…` (a `Menu` of binders).
- Holding editor: a `Picker("Binder", …)` row.
- Scanner: an `Add scans to` choice with the scanner's other options (next to Lock to a set), default Main. The scan tray header shows `Adding to Trade binder` when it isn't Main.

## Sharing and trade

- **The binder limit is applied in the database, not the browser.** `shared_cards`, `shared_profile` (counts) and `find_collectors` (counts and previews) filter by the link's binder server-side, so cards outside it are never sent. Binder names are user text: render them escaped, and cap them at 40 characters on the server too.
- Share links can be limited to one binder, with an `Only this binder` picker in the share sheet, default `Everything`. This is additive: a new optional field on the share-link row, specified in the share PR.
- Trade's "my cards" picker gets the same chips, so you can trade from the trade binder.

## Empty, loading, error, huge

| State | What shows |
|---|---|
| A new binder with no cards | `Empty`: title `No cards in Trade binder`, body `Move cards here from the list, or set it as where new cards go.`, button `Add cards` |
| Only Main exists | The chip row shows `All · Main · + New binder`. Don't hide it, because it teaches the feature. |
| Move fails (offline, signed in) | The move is saved locally and syncs later, like any edit. No error. |
| Binder list fails to sync | The last known list is kept. Cards with an unknown `binder_id` show under Main until it syncs. |
| 10,000+ cards | Binder totals are worked out in the same pass as the collection totals (one loop, no per-binder query). |

## Done when

- [ ] `holdings.binder_id` and `Holding.binderID` are added (nullable), with a migration test showing existing cards are untouched and show in Main.
- [ ] Web and iOS: the chip switcher, per-binder value, chart and tiles, create / rename / delete (delete moves cards to Main), and single and multi-move with the exact wording above.
- [ ] The scanner can add straight to a chosen binder.
- [ ] The sum of all binders equals the collection total. There's a test for it.
- [ ] A test shows a save from a device that doesn't send `binder_id` leaves the binder unchanged, and a binder-limited share link returns only that binder's cards from `shared_cards`.
- [ ] Screenshots at 390 px and desktop, light and dark, on a side branch.
