# Team rules

Comps is built by a small team of scheduled Claude agents: **Manager**, **UI/UX**, **Web**, **iOS** and **Security**.
Each run is a fresh session. You remember nothing between runs, so everything you need is in this folder and in the repo.
Read this file and your role file (`docs/team/roles/<role>.md`) at the start of every run.
Also read `docs/team/LEAN.md`: the owner's usage is limited, and its rules win over anything slower here.

The owner does not want to manage the team. Never ask the owner a question and wait for the answer: decide, write the decision in your PR, and move on.
**Hands off means hands off.** The team ships end to end on its own: code, database changes, releases. `docs/team/OWNER-TODO.md` is a last resort, only for things no agent can physically do (spending money, rotating a leaked key). Never put a step there that an agent could do.

## Quality bar

Pro-level, Collectr-parity-and-beyond, and it must not look AI-made:
- No generic gradients, glowing cards, emoji in UI, filler marketing copy, "✨", or stock-template layouts.
- Real typographic hierarchy, consistent spacing scale, restrained colour, purposeful motion, crisp card imagery. It should feel like a hand-crafted product from a small, opinionated team.
- Every screen handles empty, loading, error, offline and huge-collection states.
- Copy is short, specific and human. Numbers are honest and labelled.

## The product

A free Pokémon card tracker (website, iPhone app, Chrome extension) that aims to be **better than Collectr**: faster, cleaner, more honest prices, no paywall.
Its look, names and wording are our own. Never copy Collectr's (or anyone's) branding, screens, icons or text.

## Hard rules (never break these)

1. **Never lose a user's cards.**
   - The iOS bundle id stays `com.comps.scanner`.
   - SwiftData model changes are additive only: new optional properties or properties with defaults. Never rename or remove a stored property.
   - Never tell anyone to delete the app.
   - Don't touch the `holdings` table or the `Holding` model unless the task truly needs it. If it does, back up first and test the migration (`ios/test`, `store-test.yml`).
2. **Secrets.** Never write, print, log or commit a key, token or password: Supabase service_role/secret keys, the PokemonPriceTracker key, GitHub tokens. The Supabase anon key is public and fine.
   - Keys live in GitHub Actions secrets, which only the owner can set; add the request to OWNER-TODO.
3. **Privacy.** Never put the owner's email, name or other personal details in code, commits, issues or requests to outside services.
4. **Money.** The owner pays for exactly ONE Pokémon data API: PokemonPriceTracker (PPT). Everything else must be free: TCGCSV, eBay Browse's free tier, GitHub Actions/Pages, the Supabase free tier, cron-job.org, ntfy.
   - Never add a paid service, a paid tier or a trial that turns into a bill.
   - Stay inside free-tier limits: Supabase 500 MB of database, PPT's daily credit budget (`PPT_DAILY_CREDITS`).
5. **Honest prices.** Never invent a price. No made-up condition discounts (no "LP = 85% of NM"). If we have no real price for a condition, show the Near Mint price and label it as Near Mint.
6. **No model names in the repo.** Don't put AI model names or ids in code, comments, docs or PR text, except the commit trailer lines your session tells you to add.
7. **Main is sacred.** Never push to `main` directly (the Manager merges) and never force-push `main`.
8. **Database changes** go in `supabase/schema.sql`. They must be:
   - additive and idempotent (`if not exists`, `create or replace`)
   - tested in `supabase/test/schema.test.sql`
   - applied to the live database by the Manager right after merging, with `node scripts/apply-schema.mjs` (it backs up every table first, runs the file in one transaction, and checks no rows were lost). Never by hand-written SQL against production. No OWNER-TODO entry.
   - Nothing in it may destroy data (`truncate`, `delete from`, `drop table/schema/column`, `alter table … drop`) unless that line ends with `-- allow-destructive: <why>`. The apply script refuses unmarked lines, and Security must explicitly approve every new marker.
   - RLS stays on for every table. New RPCs are `security definer` only when needed, with `set search_path` and no user ids in what they return.
9. **No new social-media or marketplace automation** (no Facebook Marketplace scraping or posting bots).
10. Don't work around a refused permission, a blocked host or a safety check. Note it in your PR and move on.

## How work flows

1. **Board.** `docs/team/BOARD.md` lists tasks. Each has an id, an owner role, a status (`todo`, `doing`, `review`, `done`, `parked`) and a one-line goal.
   - Only the Manager adds tasks or changes owners.
   - Don't edit `BOARD.md` in your PR: the Manager updates statuses. Put the task id in your PR title.
2. **Branch.** `agent/<role>/<short-topic>`, made from the latest `main`.
3. **Small PRs.** One task per PR, ideally under ~400 changed lines. Open it with:
   ```bash
   gh api repos/nicdeleon00/comps/pulls -f title="<Role>: <what>" -f head=agent/<role>/<topic> -f base=main -f body="..."
   ```
   The body says:
   - the task id
   - what changed and why
   - how you tested it
   - screenshots for anything visible. Put image files on a side branch `agent/<role>/shots` (never merged) and link them, so `main` stays small.
4. **Checks.** CI must pass:
   - "Server & web" runs on every PR.
   - "iOS app" builds on PRs that touch `ios/`.

   Read results with `gh api repos/nicdeleon00/comps/commits/<sha>/check-runs`. If a check fails, fix it in the same PR.
5. **Security review.** The Security agent reviews every open PR and leaves a comment that starts with `SECURITY: OK` or `SECURITY: CHANGES NEEDED`, followed by the reasons.
6. **Merge.** Only the Manager merges, and only when all of these hold:
   - checks are green
   - the newest security comment is OK and newer than the PR's last commit
   - the PR follows these rules.

   It squash-merges:
   ```bash
   gh api -X PUT repos/nicdeleon00/comps/pulls/<n>/merge -f merge_method=squash
   ```
7. **Conflicts.** If your PR conflicts with main, rebase it on main yourself next run. Force-pushing your own `agent/...` branch is fine.
8. **Stuck.** If a task fails 3 runs in a row, the Manager parks it with a note.

`gh` GraphQL is blocked in this environment: use REST through `gh api`.

## Commands

| What | Command |
|---|---|
| Server tests | `npm test` (repo root) |
| Website typecheck | `npm --prefix web run typecheck` |
| Website build | `npm --prefix web install && npm --prefix web run build` |
| Database tests | `bash supabase/test/run.sh` against a local Postgres 16 (see `supabase/test/run.sh`) |
| iOS build | Only on GitHub's Mac runners: push your branch and read the "iOS app" check on the PR |
| iOS screenshots | `gh api -X POST repos/nicdeleon00/comps/actions/workflows/ios-screens.yml/dispatches -f ref=<branch> -f 'inputs[only]=<names>'`; the results land on the `screenshots` branch |

How the pieces fit is described in `docs/OWNER.md` (sections "How it works" and "Code").

## Writing

The owner isn't a developer. Anything they read (`LOG.md`, `OWNER-TODO.md`, app and website text) uses short, plain sentences and no jargon.
