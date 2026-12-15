# Board

The Manager adds tasks and assigns owners. Owners move their own tasks to `doing` / `review`.
Statuses: `todo`, `doing`, `review`, `done`, `parked`.

| id | owner | status | goal | done when |
|---|---|---|---|---|
| T1 | web | todo | Check the condition-price shape PokemonPriceTracker returns and make `conditionsFrom` read it | A "Prices & website" run shows LP/MP/HP prices stored for some cards, or the PR explains with log evidence that the API doesn't return them |
| T2 | uiux | todo | Spec for Jumbo cards: how they show up in search, the scanner, collection and prices on web and iOS | `docs/design/jumbo.md` merged |
| T3 | security | review | First full audit of `supabase/schema.sql` (RLS, definer functions, what anon can call) | Findings in `docs/team/SECURITY.md`; small fixes in a PR |
| T4 | ios | todo | Scroll and memory check on Collection, History and Master Sets with 1,000+ cards; fix the worst problem | PR with a measured or clearly reasoned improvement, build green |
| T5 | web | todo | Fix any failing or warning-heavy step in the latest "Prices & website" and "Nearby stock" runs | Next runs are green, or the PR explains what's left |
