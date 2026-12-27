# CSV import and export

Task: T12. Owners after this spec: Web (website), iOS (app).

## The problem

1. **No way in.** People moving to Comps have hundreds of cards in another tracker or on TCGplayer. Adding them one by one is the biggest reason not to switch.
2. ~~**Our export is for machines.**~~ Fixed. `Download backup` saves two files and Import reads both: a CSV with headings a person can read, and the JSON, which is the complete copy. The JSON is the one to restore from — the CSV has no binder column, so cards restored from it all land in Main.
3. **iOS has no export at all.**

## Rules

- **Restoring a backup goes through the ordinary import.** Every row in the JSON carries its Comps ID, which the matcher already treats as an exact match, so a backup takes the same path and the same review list as any other file rather than a private one. Binders named in the file are put back first, because a card added to a binder that doesn't exist yet counts as Main and nothing would move it afterwards; a binder you already have keeps the name you gave it. Only binders a card is actually in come back, so one you emptied and deleted stays deleted.
- **Import only adds.** It never deletes, replaces or edits a card already in the collection (hard rule 1). Every import is one add in History, so its `Remove all` button in History undoes it.
- **The file stays on the device.** It's read in the browser or the app. Nothing is uploaded except the new holdings, through normal sync.
- **No prices come in from other apps.** We keep what you paid (`Paid each`) and your own value if the file has one. Market prices in the file are ignored, and Comps prices the cards itself.
- **Our own look and words.** We name the source in plain words (`TCGplayer file`, `Collectr file`) only so people know what we read. No logos, colours or wording from those apps.

## Our CSV format ("Comps CSV")

One row per holding line, UTF-8 with a BOM (so Excel opens accents correctly), comma-separated, with a header row. Columns, in this order:

| Header | Example | Import? | Notes |
|---|---|---|---|
| `Name` | `Charizard ex` | yes | |
| `Set` | `Obsidian Flames` | yes | |
| `Number` | `125/197` | yes | number and set size, as printed |
| `Printing` | `Holofoil` | yes | our printing label (`Standard` when it's the only one) |
| `Condition` | `NM` | yes | `NM`, `LP`, `MP`, `HP`, `DMG`; `NM` for graded |
| `Grader` | `PSA` | yes | empty for raw |
| `Grade` | `10` | yes | empty for raw |
| `Quantity` | `2` | yes | |
| `Paid each` | `41.50` | yes | plain number, no `$` |
| `Date added` | `2026-11-03` | yes | `YYYY-MM-DD` |
| `Language` | `English` | yes | `English`, `Japanese` or `Chinese` |
| `My value` | `60` | yes | your own value for one copy, if set |
| `Notes` | `pulled at league` | yes | |
| `Market value each` | `38.20` | no | today's price, for reading in Excel |
| `Market value total` | `76.40` | no | |
| `Comps ID` | `tcg:512345` | yes | matched first when present |

File name: `comps-collection-2026-12-15-412-cards.csv`.

**Safe cells.** Names, set names and notes are free text, and some come from imported files. So:

- Any cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is written with a leading `'`. Excel and Google Sheets then show it as text instead of running it as a formula.
- Values are quoted per RFC 4180: quotes are doubled, and any cell with a comma, quote or newline is quoted.

The JSON backup stays exactly as it is (it's the full-detail copy). Only the CSV changes.

## Formats we import

The importer finds the format from the header row, matching names case-insensitively and ignoring spaces and punctuation. It doesn't care about column order or extra columns.

| Format | How we recognise it | Columns we read |
|---|---|---|
| Comps CSV | `Comps ID` or `Name`+`Set`+`Number`+`Printing` | everything marked "yes" above |
| TCGplayer file (collection or inventory export) | a `Product ID` / `TCGplayer Id` column, or `Product Name`/`Simple Name` + `Set Name`/`Set` + `Number`/`Card Number` | product id, name, set, number, `Printing`, `Condition`, `Language`, `Quantity` / `Total Quantity` |
| Collectr file | `Portfolio Name` or `Product Name` + `Card Number` + `Card Condition` | product name, set, card number, `Variance` (printing), `Grade`, `Card Condition`, `Quantity`, `Average Cost Paid`, `Date Added`, `Notes`, `Price Override` (→ `My value`) |
| Anything else | at least a name column (`Name`, `Card`, `Card Name`, `Product Name`) | name, plus set, number, quantity, condition if found |

> Before shipping, Web and iOS must test each importer against a real exported file from that app (with made-up cards) and commit that file, with no personal data, as a test fixture next to the parser's tests. If a real header differs from this table, follow the real file and note it in the PR.

### Mapping values

- **Condition:** `Near Mint`, `NM`, `Mint`, `NM-M` → `NM`. `Lightly Played`, `LP`, `Excellent` → `LP`. `Moderately Played`, `MP`, `Good` → `MP`. `Heavily Played`, `HP`, `Played` → `HP`. `Damaged`, `DMG`, `Poor` → `DMG`. Blank or unknown → `NM`, and the row is flagged `Condition not read, set to NM`.
- **Grade:** a text like `PSA 10`, `BGS 9.5`, `CGC 9` gives grader and grade. `Ungraded`, `Raw` or blank → raw.
- **Printing:** run through the same rules as the server's `variantKey` (`Holofoil` → `holofoil`, `Reverse Holofoil` → `reverseHolofoil`, `1st Edition Holofoil` → `1stEditionHolofoil`). If the card doesn't have that printing, use its regular printing and flag the row.
- **Language:** English → English catalog. Japanese → Japanese catalog. Chinese → matched in English with `language: zh` (as the editor does). Anything else is skipped: `Language not supported yet`.
- **Quantity:** whole numbers 1–999. Otherwise the row is skipped: `Quantity not read`.
- **Money:** strip `$`, `,` and spaces. Anything that isn't a number becomes empty, never 0.
- **Text cells:** one leading `'` before `=`, `+`, `-`, `@`, a tab or a carriage return is removed, so a Comps CSV round trip gives back the same text.

### Matching a row to a card (in this order)

1. `Comps ID`, or a TCGplayer product id → `tcg:<id>`. Exact, but only when the id matches `^tcg:[0-9]{1,12}$` (or is 1–12 digits for a TCGplayer id) **and** that card is in our catalog. Otherwise go on to step 2. Made-up ids never reach synced holdings.
2. Set + number (both normalised: no leading zeros, case-insensitive).
3. Name + number.
4. Name + set.
5. Name only, when exactly one card has that name.

Results 1–2 are **Matched**. Results 3–5, or 2 with a name that doesn't fit, are **Check**. No result is **Not found**.

## Screens

### Entry points

| | Web (`Collection.tsx`) | iOS (`CollectionView.swift`) |
|---|---|---|
| Import | New button `Import` (icon: upload arrow) left of `Download backup` | Toolbar `…` menu → `Import from file` (`square.and.arrow.down`) → `.fileImporter` for `.commaSeparatedText` and `.plainText` |
| Export | `Download backup` keeps its name and saves both files | Same menu → `Export as CSV` (`square.and.arrow.up`) → share sheet with the Comps CSV |
| Empty collection | The empty state gets a second button: `Import from a file` | The same, under the existing empty-state text |

### Step 1: reading

A sheet (web: the existing sheet component; iOS: `.sheet`, medium and large detents) titled `Import cards`:

- While reading: spinner and `Reading 412 rows…`. Over 300 rows, show progress: `Matched 180 of 412`.

### Step 2: review

Header line: `TCGplayer file · 412 rows`.

Three counts in a row, tappable as filters (web `.chips`, iOS `ChipBar`):

- `Ready 398` (default view)
- `Check 10`
- `Not found 4`

Each row is a normal card row (`CardRow` on both platforms): thumbnail, name, `cardLine`, and on the right the quantity and condition badge (`×2`, `Raw · LP` / `PSA 10`).

- **Check** rows show the line from the file under the card in `.faint` / `.tertiary`: `File: "Charizard ex 125 Obsidian"`. Tap opens search, prefilled with that text, to pick the right card. Swipe or a ✕ button removes the row.
- **Not found** rows show the file line and a reason (`No card with that name and number`, `Language not supported yet`, `Quantity not read`). They can't be added, but tapping one opens search to pick a card by hand, which moves it to Ready.

Option (one switch, under the counts):

- `Skip cards I already have` — on by default. A row is "already have" when the same card, printing, condition and grade is in the collection. Those rows are counted in Ready but greyed out, with `Already in your collection`. Turned off, they're added as more copies.

Footer button (sticky at the bottom, full width at phone size, primary style):

- `Add 398 cards` (counts quantity, not rows). Disabled at 0: `Nothing to add`.
- Secondary: `Cancel`.

### Step 3: done

The sheet closes and a toast shows `Added 398 cards. To undo, use Remove all in History.` All imported holdings get the same `createdAt` (the moment of import), so History groups them as one add with its existing `Remove all`. No new field on `Holding`.

Rows that were left as Check are **not** added. The count on the button already reflects that.

## Loading, empty and error

| State | Message |
|---|---|
| Not a CSV / can't read | `We couldn't read this file. Save it as CSV (comma-separated) and try again.` |
| Over 5 MB or 10,000 rows | `This file is too big. Split it into files under 5 MB and 10,000 rows.` |
| Header found but no rows | `No cards found in this file.` |
| No name column | `We couldn't find card names in this file. It needs a column called Name or Card Name.` |
| Catalog still loading (iOS offline index) | Spinner with `Getting the card list ready…` |
| Sync off / signed out | Import works locally. No extra message. |
| Export with no cards | Export buttons are disabled (web `disabled`, iOS menu item hidden). |

## Spacing, sizes and accessibility

- Sheet uses the existing sheet padding. Rows use the existing row height; tap targets are 44 pt.
- Counts use the chip style already in `styles.css` (`.chip`, pressed = selected) and `ChipBar` on iOS.
- At 320 px the footer button text stays on one line (`Add 9,999 cards` fits). Names truncate, counts don't.
- VoiceOver: each count chip reads `Ready, 398 cards`. Check rows read `Needs a check: Charizard ex. From file: Charizard ex 125 Obsidian`.

## Done when

- [ ] Web and iOS export the Comps CSV with the headers and order above. The web JSON backup is unchanged.
- [ ] Importing a Comps CSV we exported gives back the same cards (round trip), and with `Skip cards I already have` on, importing it a second time adds nothing.
- [ ] TCGplayer and Collectr files import with Ready / Check / Not found as specified. A real header sample of each, with no personal data, is committed as a test fixture and covered by a test.
- [ ] Imports only add cards and land as one History add that `Remove all` removes in one go. No change to `Holding` or `holdings`.
- [ ] An export test with the note `=HYPERLINK("http://x","y")` writes it as `'=HYPERLINK(...)` (quoted), and importing that file gives back the original note.
- [ ] A row with a `Comps ID` that isn't in the catalog (or doesn't match `^tcg:[0-9]{1,12}$`) is matched by set and number instead, or ends up Not found.
- [ ] Prices from other apps are never stored. `Paid each` and `My value` are.
- [ ] All error messages above appear with the exact words.
- [ ] Works at 320 px with no sideways scroll, in light and dark, and at the largest text size. Screenshots of steps 2 and 3 at 390 px and desktop in each PR.
