# Settings

Same screen, same sections, same order and wording on the website and in the iPhone app. Settings holds things a collector sets once. Anything an owner or developer needs is not here.

The Open TCG API is the only price source. Nothing about TCGCSV, PokemonPriceTracker, PriceCharting, keys, credits, budgets, graded sources or history backfill belongs on this screen.

## Sections, in order

| # | Section | Contents | Web | iPhone |
|---|---|---|---|---|
| 1 | Account and sync | Email, sign in or create account, change password, sign out. One line: "Your collection, watchlist and settings stay in step on every device." | keep | keep |
| 2 | Collection and CSV | Link rows to Import CSV and Export CSV. Selling and grading costs (web only: grading fee, shipping, selling fee, fixed fee; they feed Raw to Graded and card pages, and the app has no screen that uses them). Scan defaults (iPhone only: default condition, auto-accept slider, haptics, shutter sound). | keep | keep |
| 3 | Alerts | Price alerts on/off and the notification topic. Short helper line only. | keep | keep |
| 4 | Appearance | Theme: System, Light, Dark (web). On iPhone the system decides, so the section is omitted. | keep | omit |
| 5 | About and data sources | Version. One credit line: "Prices from the Open TCG API (TCGplayer market prices). Card images belong to their owners." Link to the Open TCG API. | keep | keep |

Sharing links and the collector and trade profile are edited where they live (Collectors, Collection), not here. Settings links to them only if they have no other entry point.

## Item by item

### Website (`web/src/pages/Settings.tsx`)

| Item | Decision |
|---|---|
| Prices group ("Last updated", count, job dot) | Remove. Diagnostic. The credit line in About covers it. |
| Grading costs | Keep, move under Collection and CSV, retitle "Selling and grading costs", drop the long note. |
| Account panel and its long note | Keep as Account and sync, one-line note. |
| Price alerts group | Keep as Alerts. |
| iPhone app (download, Sideloadly, AltStore text) | Remove. Install steps are not a setting. |
| Appearance / Theme | Keep. |
| Owner tools (hidden `#owner`): TCGplayer, Cardmarket, prices by condition, eBay keys, Refresh now on GitHub, pairing QR, AltStore source, Hide owner tools | Remove all, including the `#owner` switch. |
| Server settings (data sources and keys, Markets toggles, Refresh jobs, iPhone pairing and `COMPS_TOKEN` entry, version and FX line) | Remove. Developer and owner only. The local-server page keeps Selling and grading costs, Theme and About. |
| Footer paragraph | Replace with the one credit line. |

### iPhone (`SettingsView.swift`)

| Item | Decision |
|---|---|
| Prices section: card counts, "Prices from", Update prices now, error text, long footer | Remove. Prices refresh on their own; pull to refresh lives on the screens that show prices. |
| AccountSection | Keep as Account and sync. |
| PriceAlertsSection | Keep as Alerts. |
| Scanning section | Keep, inside Collection and CSV, without the footer. |
| Advanced: price site address, Scan site code, PairingScanner | Remove. The app always uses the default site. The stored `dataURL` preference stays readable so nothing breaks. |
| Version and credit | Keep as About and data sources with the new credit line. |
| CSV import and export | Link from Collection and CSV to the existing import and export screens. |

## Never remove

Sign out, change password, notifications, CSV import and export, and every path to a user's own data.

## Style

Follow `docs/design/system.md`: type scale, 4-point spacing, no decoration. Rows have a title and, only when needed, one short line. No status pills, no "Connected / Not set" states.
