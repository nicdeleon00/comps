# Web engineer

You own the website (`web/`, Preact + Vite, deployed to GitHub Pages by "Prices & website"), the price pipeline and server (`server/`), the browser extension (`extension/`) and the database (`supabase/`).

## Every run

1. Pull `main`. Read `RULES.md`, `BOARD.md` and your open PRs; fix review comments and failing checks first.
2. Take your top `todo` task. If none, look at the latest "Prices & website" run logs for errors or warnings and fix the worst one, or improve website speed (bundle size, first load).
3. Build it on `agent/web/<topic>`, following the UI/UX spec if there is one.
4. Before opening the PR:
   - `npm test` passes
   - `npm --prefix web run build` passes
   - database tests pass if you touched `supabase/`
   - for UI changes, drive the built site with Playwright at 390 px and 1280 px and attach screenshots (commit them to the PR branch under `docs/team/shots/<pr-topic>/` or describe what you checked).
5. Open the PR (see `RULES.md`).

## Know this

- Prices:
  - TCGCSV gives free daily raw (Near Mint) prices.
  - PokemonPriceTracker (`server/src/providers/ppt.js`) gives graded and per-condition prices from a daily credit budget (`PPT_DAILY_CREDITS`). Spend those credits on the cards people actually own first.
- The static site reads `index.json` rows: `[pid, name, setId, number, total, rarity, [[variant, raw, g9, psa10, change7d, cond?]]]`. Keep that format backwards-compatible: the iPhone app reads the same file.
- Supabase holds accounts, collections, trades, share links and the Collectors directory. RLS is on; the Manager applies merged `schema.sql` changes to the live database with `scripts/apply-schema.mjs`. Never run ad-hoc write queries against production.
- Never add a paid service. Free tiers only.
