# Comps design system

Task: T24. Everyone building UI uses this, on web and iOS. When a screen and this file disagree, the screen is wrong.

## Why

The product looks assembled rather than designed, and the numbers say so:

- **Web uses 24 different font sizes** (10 to 48 px, in steps like 12, 12.5, 13, 13.5 and 14), set in CSS, in `font:` shorthands and in 36 inline `fontSize`s.
- **Spacing uses 33 different values**, including 1, 3, 5, 7, 9, 11 and 13 px.
- **Corners use 13 radii.**
- **iOS mixes text styles with 24 fixed `.system(size:)` fonts**, which don't grow with Dynamic Type.

A small, opinionated team picks a few sizes and sticks to them. This is that list.

## Principles

1. **Numbers are the hero.** Prices get the biggest, boldest type on any screen and `tabular-nums` / `.monospacedDigit()`. Labels stay quiet (secondary colour, small).
2. **One accent.** `--accent` / `Color.accentColor` is for things you can tap and for the selected state. Green and red are only for up/down money. Everything else is greyscale.
3. **No decoration that doesn't carry meaning.** No gradients except the ones that carry meaning: chart fills, skeleton shimmer, edge fade masks and the holo sheen on card art. No glows, no coloured shadows, no emoji, no sparkles.
4. **Card art is the only colour-rich thing on screen.** UI around it is calm, so the cards pop.
5. **Copy is short and specific.** Say what the number is, which condition, from when. No "Unlock", "Supercharge" or exclamation marks.

## Identity

An auction catalogue, not a dashboard. Three things carry it, and nothing else needs to:

1. **Paper, not white.** The page is warm off-white (`--bg: #faf8f4`) and the ink is warm near-black (`--label: #1a1613`). Panels are the only pure white, so they lift off the page without a shadow doing the work.
2. **A serif names things.** Page titles, section heads, settings-group heads and the wordmark are set in **Instrument Serif** (`--serif`, self-hosted at `web/public/fonts/`, 21 KB, falls back to Georgia). Everything you read quickly — rows, labels, buttons, numbers — stays in the system sans. A serif on a price or a table is wrong.
3. **Ink navy, used sparingly.** `--accent: #1b3c6e`, not a bright system blue. It marks what you can act on: the primary button, links, the selected state. Nav icons and decorative glyphs are ink, not accent, so the accent keeps meaning.

Corners are small (4–16 px), buttons are rectangles with a hairline rather than pills, and group labels are uppercase at 10 px with wide tracking. The card art is the only loud thing on any screen; the chrome stays quiet around it.

## Type scale

Eight steps. On web, define them as tokens in `styles.css` and use only these. On iOS, use the matching text style, so Dynamic Type works.

| Token (web) | Size / line height / weight | iOS text style | Used for |
|---|---|---|---|
| `--t-display` | serif 40 / 1.08 / 400, `-0.012em` | `.largeTitle` (serif) | Page titles |
| `--t-title` | serif 32 / 1.12 / 400 | `.title` (serif) | Secondary page titles (a store, a collector) |
| `--t-heading` | serif 24 / 1.2 / 400 | `.title2` (serif) | Section heads ("Best deals right now") |
| `--t-headline` | 17 / 22 / 650 | `.headline` | Card and group titles inside a list (a store on Stock, a set on Sets) |
| `--t-body` | 15 / 22 / 400 (600 for row titles) | `.body` / `.body.weight(.semibold)` | Row titles, paragraphs, inputs |
| `--t-sub` | 13 / 18 / 400 | `.subheadline` / `.footnote` | Row subtitles, meta, hints |
| `--t-caption` | 12 / 16 / 500 | `.caption` | Field labels, table heads, chart axes |
| `--t-micro` | 11 / 14 / 700, `0.04em` | `.caption2.weight(.heavy)` | Badges and tags only (`JUMBO`, `PSA 10`) |

- The three serif steps are for **words that name a thing**. Prices, counts and anything in a table use the sans at the same size with `tabular-nums` — `.price-big` (48 px) and `.kpi b` are sans on purpose.
- Hero prices on desktop may go to 48 px. That's the one exception, and it's for the card-page price only.
- Display sizes on iOS that need a fixed look (the 42/44 pt prices) use `@ScaledMetric(relativeTo: .largeTitle)`, as #11 does. Never a bare `.system(size:)` for text people read.
- Off-scale sizes map to the nearest step: 12.5 and 13.5 become 13, 14 and 14.5 become 15, 10.5 and 11.5 become 11 (badges) or 12.

## Spacing scale

A 4-point scale: **2, 4, 8, 12, 16, 24, 32, 48, 64**. Web tokens are `--s-1` (4) … `--s-8` (64), with 2 kept for hairline nudges only.

| Use | Value |
|---|---|
| Icon ↔ text, badge ↔ name | 6 → **8**; 4 inside compact chips |
| Inside a row (thumb ↔ text) | 12 |
| Row vertical padding | 12 (10 → 12) |
| Inside panels and sheets | 16 on phones, 20 → **24** on desktop |
| Between fields in a form | 16 |
| Between sections | 32 (phones), 48 (desktop) |
| Page gutter | 16 (phones), 32 (desktop), as now |

Values like 1, 3, 5, 7, 9, 11, 13, 18, 22, 26 and 30 go to the nearest step.

## Corners

Four radii: **4** (`--r-sm`: badges, chips, segmented thumbs), **7** (`--r-md`: inputs, buttons), **11** (`--r-lg`: panels, cards, tiles, rows with a fill), **16** (`--r-xl`: sheets). Pills are gone from the chrome — a button is a rectangle with a hairline (`inset 0 0 0 0.5px var(--sep-strong)`), not a capsule. Card art keeps its own physical corner (4–5 % of width), which isn't a UI radius.

**Chips are not filters.** A row of capsules that narrows a list has been replaced by one `Filters`
button carrying a count (see `navigation.md`). `ChipBar` remains for chips that *label* rather than
narrow — the CSV import screen's `Ready 42 · Check 3 · Not found 1`, where each chip names a group
and its size — and for a single narrowing control used on every visit, which stays in the bar. New
narrowing controls go behind `Filters`, not into a chip bar.

The boundary on `Filters` itself: it is for narrowing controls that are **several**, or **set once
and left**. A single narrowing control used on every visit stays in the bar. That is why Stock's
distance, chain and in-stock-only went behind a sheet while Sets kept `All / Missing / Have` as
chips: Sets has one such control and it is the page's main gesture, so a sheet would make the most
common thing three taps instead of one — the same reason search stays in the bar.

## Colour

The tokens live in `styles.css`. Light: paper `#faf8f4`, ink `#1a1613`, accent `#1b3c6e`, up `#1f6b45`, down `#a8322b`, warn `#8a5a12`. Dark is warm charcoal (`#14120f`), never pure black, with the accent lightened to `#9cc0f0` so it holds contrast. iOS reads the same navy from `AccentColor.colorset`. The rules for using them:

| Role | Web | iOS |
|---|---|---|
| Text | `--label`, `--label-2` (secondary), `--label-3` (only for disabled and placeholders, never information: it fails AA) | `.primary`, `.secondary`, `.tertiary` (same rule) |
| Fills | `--fill` (controls), `--fill-2` (quiet backgrounds) | `tertiarySystemFill`, `quaternarySystemFill` |
| Tap and selected | `--accent`, `--accent-fill` | `accentColor` |
| Money up/down | `--up` / `--down` and their fills, only for gains, losses and changes | `Color.up` / `Color.down` |
| Grader colours | `--psa`, `--bgs`, `--cgc`, `--sgc`, only on grade badges | `Grader.tint` |
| Warnings | `--warn` for "check this" states (scanner `?`, imports to check) | `.orange` |
| Chinese band | The one red block, only on Chinese cards | `LanguageBanner` |

No other hues. Avatars are a muted single colour (see #36), not a gradient.

## Motion

- Only for change of state: sheets, a price that updates (`numericText`/`Counter`), the segmented thumb, row enter on first load. Use `--spring` / `--smooth` on web and `.snappy` / `.smooth` on iOS.
- No looping or attention-seeking animation, except the loading shimmer.
- Honour `prefers-reduced-motion` / `accessibilityReduceMotion`: fades instead of movement.
- A big card is a thing you can pick up: drag it sideways and it turns, leans up to ~26-30°, lifts
  a little and catches the light. Up and down is always the page's, so holding a card can never
  leave you unable to scroll. Let go and it lays itself flat. A mouse does the same on hover.
- A thing that arrived by moving leaves the same way. The card sheet rises in and sinks back out;
  on a phone it slides down off the bottom. Nothing that moved in may blink out.
- On a phone the card sheet is a sheet: a grab bar at its top, and dragging it down closes it, past
  110px. The drag only takes the gesture from the top of what the sheet shows and only downward,
  so it never fights scrolling through the card. Let go short of that and it springs back.

## Components (one of each)

| Thing | Web | iOS |
|---|---|---|
| Card row | `CardRow` / `.row` | `CardRow` |
| Bar rows (grade, condition) | `.ladder-chart` | the `ladder` layout |
| Badge | `.badge` (+ `.grade`, `.jumbo`, `.accent`) | `GradeBadge`, `JumboLabel`, `ChineseLabel` |
| Segmented | `Segmented` | `Picker(.segmented)` / `ChipBar` for scrolling filters |
| Empty state | `Empty` | `ContentUnavailableView` |
| Panel | `.panel` / `.source` | `.panel()` |

A new screen reuses these. A one-off style needs a reason in its PR.

## Screens that break it most (fix in this order)

1. **Website card page** (`CardPage.tsx`): 29 inline `style={{}}`s with their own font sizes and margins. Move them into classes on the scale. It's the most-visited page.
2. **`pages.css` overall**: 290 off-scale values (sizes, spacing, radii). Do this file by file in small PRs, starting with the rules the card page and Collection use.
3. **iPhone Collection header**: the 160 pt chart, three stat tiles and a 42 pt fixed-size value. See `docs/design/audit-ios-collection.md`.
4. **Add / edit card sheet** (`HoldingSheet.tsx`): 14 inline styles, and 12/13/14 px text mixed in one form.
5. **Settings** (`Settings.tsx`): 14 inline styles, and section spacing that changes from block to block.
6. **iOS fixed fonts**: the 24 `.system(size:)` uses. Keep the scanner overlay ones (camera UI) and the card-art placeholder letter, and move the rest to text styles.

## Done when

- [ ] `styles.css` defines the type, spacing and radius tokens above. New CSS uses only tokens. A PR adding a raw `px` font size or an off-scale spacing value gets a review comment.
- [ ] The card page, `HoldingSheet` and Settings have no inline font sizes or margins.
- [ ] iOS has no `.system(size:)` for readable text outside the scanner overlay.
- [ ] Before and after screenshots of each fixed screen at 390 px and desktop, light and dark, on a side branch.

## How things work

The shared rules for where things are and how you do them are in `docs/design/navigation.md` ("Shared how-you-do-things rules"). They apply on web and iOS. Charts follow `docs/design/charts.md`.
