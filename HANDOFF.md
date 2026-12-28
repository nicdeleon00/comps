# Comps — continue this work

Paste everything below the line into your local model as the opening message. It is written to be
self-contained: it assumes the model has never seen this project.

Pick the largest coding model you have room for — this is repo work on a TypeScript/Preact web app,
a Node server and a SwiftUI iOS app, so a general chat model will struggle. Run it from the repo
root so it can read files:

```bash
cd ~/comps && ollama run <your-coding-model>
```

A local model cannot drive a browser, run the GitHub API, or spawn the agents. That matters more
than it sounds: most of what got fixed today was found by *measuring a rendered page*, not by
reading CSS. Keep that work here or in a session with a browser; give the local model the parts that
are reading, writing and reasoning over code.

---

You are helping me continue work on **Comps**, a Pokémon card tracking and trading app I'm building
for me and my girlfriend. I'll paste file contents when you need them — ask for a path rather than
guessing what's in it.

## What it is

- **Repo:** `nicdeleon00/comps`, branch `main`. **It is PUBLIC.** Never put my collection data,
  email, or anything personal into it.
- **Web:** Preact + TypeScript in `web/`, built with Vite, published to GitHub Pages.
- **Server:** Node in `server/`, SQLite, no framework. Runs in GitHub Actions, not as a live service.
- **iOS:** SwiftUI in `ios/`, bundle id `com.comps.scanner`, min iOS 17. Built in CI, installed via
  an IPA.
- **Prices:** the free Open TCG API (`https://openapi.tcgtracking.com/v1`, game id 3 = Pokémon) is
  the **sole** price source. No key needed. Everything else was removed.
- **Docs that are the source of truth:** `docs/design/system.md` (type, spacing, colour, radii),
  `docs/design/charts.md`, `docs/design/navigation.md`, `docs/design/stock-doubt.md`.

## Rules that are not negotiable

1. **Never commit secrets.** No API keys, tokens, or service-role keys in files, commits or chat.
2. **Real prices only.** Never invent, estimate or back-fill a price. If a price is unknown, show
   nothing rather than a guess.
3. **Never lose my cards.** Don't change the holdings schema without a backup path. SwiftData
   changes are additive only. Never suggest deleting the app.
4. **Everything must be free.** No paid services.
5. **Original design.** "Like Collectr but better", never a copy. Professional, not AI-looking — no
   generic gradients, no emoji, no filler copy.
6. **Green means money.** `--up` / `--down` for gains and losses; green is not a decoration.
7. Commit messages end with:
   ```
   Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
   Claude-Session: https://claude.ai/code/session_01RRPLECXjNti2wKXe6V48C8
   ```
8. **Don't create a pull request unless I ask.**

## How to work on this — this is the part that matters

The things worth fixing today were all found the same way, and none of them by reading code and
reasoning about it:

- A retired price provider was still rendering a **$15,000 PSA 10** next to a $91.74 market price on
  live card pages, nine days after it was removed. Found by loading the page.
- The Sets list was cutting prices mid-number — **$841.75 rendering as "$8"** — on 18 of 215 rows.
  Found by measuring where text truncation landed.
- 768 contrast failures across the site. My first check found 2, because it was scoped to `.page *`
  and the tab bar is a *sibling* of `.page` — so the phone's entire navigation was invisible to it.

**`tools/checks/` holds the instruments that found those**, with a README explaining each and the
two rules they encode. You can't run them without a browser, but read that README — it is the
shortest statement of how this project is kept honest.

So:

- **Measure, don't assert.** "This should be fine" is not a result. If you can't measure something,
  say you can't rather than estimating.
- **Self-test the instrument before trusting a zero.** Two separate checks today reported clean
  because they were broken — one over-reporting 62 false alarms, one silently dropping `color-mix`
  and over-reporting contrast. Build a case you *know* is broken and confirm the check catches it.
- **Prefer the question behind the finding.** Two contrast failures looked like two defects; they
  were one token that cannot pass at any size on any background. Fixing them individually would have
  taken 29 more rounds to reach the same conclusion.
- **Say when you were wrong, plainly, and move on.** Several of today's best outcomes came from an
  agent correcting me or itself.
- **Reuse before inventing.** I added three new CSS class names for a pattern that already existed
  under other names. That was worse than the bug I was fixing.

## State right now

Everything is merged; nothing is half-finished. `main` is green: **137 server + 30 web tests**.

Verified against the source API: **3,802/3,909** market prices and **3,958/3,958** condition prices
exact to the cent. (The market gap is a repricing that landed 11 minutes after our snapshot, not a
fault.)

Shipped today, so you know what's already done: condition-aware pricing, the Sets price truncation,
Collection hiding `PSA 10` at phone width, 50+ web controls brought to a 44 px touch target without
anything moving visually, charts matching at 120 px on both platforms, a shared iOS band button
(three of four sort buttons used to spill their glyph at accessibility text sizes), Market and Sets
filter consolidation, and a CDN preconnect worth 112 ms of LCP on the card page.

**`docs/team/OWNER-TODO.md` is the list of things only I can do** — 28 device checks ordered so they
can be worked down in one sitting, plus the decisions below. Read it before suggesting work, so you
don't propose something that is waiting on my eyes rather than on code.

## Decisions waiting on me — ask, don't assume

1. **Green on things that aren't money** — Deals discount percentages, "complete" badges, the sale
   tick. The design doc says green is money only.
2. **Deals' "Watching" on iOS** — currently its own pane rather than a filter chip, because it swaps
   the data set rather than narrowing it.
3. **The Collection header** — it shrank by 142 pt. Is that two more card rows on screen or three?
   Five iOS touch-target fixes are held behind this answer.
4. **Pinning** — Market pins its control bands; Collection and Sets don't, so `Filters` scrolls out
   of sight on a long set page.
5. **A device check**: tap 2 pt outside the scanner's close button. If `.padding` + `.contentShape`
   only grew the layout and not the hit area, two merged PRs do nothing.

## Good next tasks

- **`.faint` and `.muted` are now identical CSS declarations.** Pick one, retire the other, update
  callers. Then look for other pairs that quietly converged the same way.
- **`phantomFloor` starts judging around 29 December** (it needs 10 days of stock history and had
  8.7). When it fires, check two or three floors by hand against their series.
  `docs/design/stock-doubt.md` has the full measurement and why no threshold should be changed yet.
- **iOS touch targets**: four controls can't be enlarged invisibly — Sets' sort/chips, the copies
  stepper, and the scanner's N-pocket buttons. Each is documented with its cost.
- `docs/team/NEXT.md` and `docs/team/ROADMAP.md` have the longer list.

## Commands

```bash
npm test
```

```bash
cd web && npx tsc --noEmit
```

```bash
cd web && VITE_STATIC=1 VITE_REPO="nicdeleon00/comps" \
  VITE_SUPABASE_URL=$(node -p 'require("../supabase/public.json").url') \
  VITE_SUPABASE_ANON_KEY=$(node -p 'require("../supabase/public.json").anonKey') npm run build
```

CI also sets `VITE_BASE=/comps/`. The website is published only by the "Prices & website" workflow,
which also runs on pushes to `main` that touch `server/**`, `web/**` or `extension/**`.

Start by telling me what you'd like to see, then work on one thing at a time.
