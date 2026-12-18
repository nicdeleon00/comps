# Sets and Master Sets: one place

Task: owner direction 2026-12-16, call 4. Owners after this spec: Web, iOS. Follows `navigation.md` (place 2, `Sets`) and `masterset-values.md` (the numbers).

## The problem

1. **Two pages for one set.** The website has `Sets` (browse by era, set page with cards sorted by price, a total "for one of each") and `Master Sets` (progress, ownership, missing cost). The app only has the Master Sets screen, under another entry point. Same set, two doors, two layouts.
2. **The names don't explain it.** "Master Sets" is jargon for most people, and `One of each` vs `Master set` is a second toggle inside it.
3. **The Sets page ignores what you own.** It shows market prices only. You can't tell from it which sets you've started.
4. **Different words** on the two platforms for the same numbers.

## The simplest version

One page, `Sets`. One set page. Two modes on the set page. No second list.

### Sets list (`/sets`)

- Title `Sets`. Sub-tabs (the shared segmented control): `All sets` · `Master sets`.
- `All sets`: every set, grouped by era, newest first, as today. Search box `Find a set`. Era chips as today.
- `Master sets`: the same list, filtered to the sets you track as a master set. Empty: `You're not tracking a master set yet.` and a line `Open any set and choose Master set.` No button needed; the list below it of `All sets` is one tap away.
- Each row, same in both sub-tabs and on both platforms:
  - set logo, name, `Mar 2024 · 198 cards`
  - `31 of 198 owned` and a thin progress bar (`--accent`) when you own at least one card; otherwise the line is `You own none yet`, no bar
  - right side: Near Mint set value (`$1,240`), and `Master` badge if you track it (small outlined tag, `--label-2`)
- The row's numbers use the rules in `masterset-values.md`. Sets with no prices show `No prices yet`.
- Sort: `Newest` (default), `Name`, `Most complete`. The `Master sets` sub-tab defaults to `Most complete`.

### Set page (`/sets/<id>`)

Header: set name, series · year · card count. Under it a segmented control:

**`Cards`** · **`Master set`**

One line under the control, which changes with it:

| Mode | The line | What counts |
|---|---|---|
| `Cards` | `One of every card in the set.` | One slot per card |
| `Master set` | `Every card in the set, in every printing.` | Every printing: normal, holo, reverse holo, pattern and promo printings |

- `Cards` is the default. Tracking is a choice: switching to `Master set` and **staying there** is what marks the set as tracked. The page remembers the mode per set (device storage; an account setting is not needed). A set you have never opened in `Master set` mode is not tracked, and doesn't appear under `Master sets`.
- Both modes show: the three tiles (`Set value`, `You own`, `Missing`), the caption and unpriced line, the set progress chart, then the grid. All from `masterset-values.md`.
- Grid: slot tiles with a price on every slot. Filters `All` `Missing` `Have`. Sort `Card number` `Most to buy` `Price: high to low`. Rarity chips move into a `Filter` button (sheet) so the toolbar stays on one line at 390 px.
- Tapping a card in `Cards` mode opens the card page (the same one as everywhere). Tapping a slot in `Master set` mode opens the printings sheet (mark what you own, as today).
- Marking a printing you own adds a Near Mint copy to your collection, as it does today. Nothing here changes how holdings are stored.

### What is removed

- The `Master Sets` entry in the sidebar and anything named `Master Sets` as a place.
- The `One of each` / `Master set` `Count` toggle (replaced by `Cards` / `Master set`).
- The separate Sets page grid that only shows prices: the same cards show in `Cards` mode with prices and ownership.

## Words (both platforms)

| Where | Text |
|---|---|
| Place | `Sets` |
| Sub-tabs | `All sets` `Master sets` |
| Mode control | `Cards` `Master set` |
| Cards line | `One of every card in the set.` |
| Master line | `Every card in the set, in every printing.` |
| Row | `31 of 198 owned` / `You own none yet` |
| Badge | `Master` |
| Empty master list | `You're not tracking a master set yet.` and `Open any set and choose Master set.` |
| Set complete | `Complete` in `--up` |

`Master set` always singular after the control and in the badge, plural only in the sub-tab.

## Paths and links

| Old | New |
|---|---|
| `/mastersets` | `/sets?tab=master` |
| `/mastersets/<id>` | `/sets/<id>?mode=master` |
| `/sets` | `/sets` |
| `/sets/<id>` | `/sets/<id>` (opens in `Cards`, or the remembered mode) |
| app `comps://mastersets/<id>` | the set page in `Master set` mode |

## States

| State | What shows |
|---|---|
| Loading | Row and tile shimmers at final size. |
| No catalog yet | `The card list isn't loaded.` and `Try again`. |
| Search with no match | `No set by that name.` |
| Offline | Last loaded sets, with the saved-prices line. |
| Huge collection | The list uses windowed rows; ownership is computed once per set, not per row render. |

## Build notes

- No server or schema change. Ownership and progress already come from `masterset.ts` and `MasterSets.swift`; the Sets list reuses `progress()` per set.
- Tracking is stored on the device (same place the `Count` mode is kept today: `comps.mastersetMode` on web). The `Master sets` sub-tab reads those per-set flags. A later PR can sync them to the account; it is not part of this spec.
- iOS needs a `Sets` tab view that today does not exist outside Master Sets; build it from the web layout.
- Do it in two PRs per platform: (1) Sets list with ownership + `All sets` / `Master sets` sub-tabs, (2) the set page with the mode control. Switch the bar in the same release as the navigation PR.

## Done when

- [ ] One `Sets` place on web and iOS, no `Master Sets` entry anywhere.
- [ ] Set page has `Cards` / `Master set` with the one-line explanation under it.
- [ ] Each row shows owned count, progress, value and the `Master` badge identically on both platforms.
- [ ] A set tracked as a master set appears under `Master sets`; an untouched set doesn't.
- [ ] Old paths and `comps://` links redirect.
- [ ] Marking printings still adds Near Mint copies; no collection data changes.
- [ ] 320–430 px, light and dark, large text.
