# Board

The Manager adds tasks and assigns owners. Owners move their own tasks to `doing` / `review`.
Statuses: `todo`, `doing`, `review`, `done`, `parked`.

| id | owner | status | goal | done when |
|---|---|---|---|---|
| T1 | web | todo | Check the condition-price shape PokemonPriceTracker returns and make `conditionsFrom` read it | A "Prices & website" run shows LP/MP/HP prices stored for some cards, or the PR explains with log evidence that the API doesn't return them. Note: today's run spent all 96 free credits before the sample line, so make sure the sample is logged even when the daily budget is used up (e.g. keep 1 credit for it) |
| T2 | uiux | todo | Spec for Jumbo cards: how they show up in search, the scanner, collection and prices on web and iOS | `docs/design/jumbo.md` merged |
| T3 | security | done | First full audit of `supabase/schema.sql` (RLS, definer functions, what anon can call) | Findings in `docs/team/SECURITY.md`; small fixes in a PR |
| T4 | ios | todo | Scroll and memory check on Collection, History and Master Sets with 1,000+ cards; fix the worst problem | PR with a measured or clearly reasoned improvement, build green |
| T5 | web | todo | Fix any failing or warning-heavy step in the latest "Prices & website" and "Nearby stock" runs | Next runs are green, or the PR explains what's left |
| T6 | uiux | todo | Spec for showing condition prices (NM/LP/MP/HP/DMG) on card pages, web and iOS: only real prices, clear "Near Mint" label when that's all we have | `docs/design/conditions.md` merged |
| T7 | security | todo | Review the GitHub workflows for secret handling: secrets never echoed, minimal `permissions:`, no untrusted input in `run:` lines | Findings in `docs/team/SECURITY.md`; small fixes in a PR |
| T8 | security | todo | Fix S1 from SECURITY.md: cap text lengths in `upsert_holdings` (e.g. notes 2,000, other text 300) and reject `user_data` values over ~256 KB, without table constraints. Touches `holdings`: no column changes, test that existing rows still sync | Schema change + tests merged, `store-test.yml`/schema tests green, OWNER-TODO entry |
