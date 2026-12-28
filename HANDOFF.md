# Comps: handoff for a local model

## For the owner: how to start

`ollama run` is only a chat window. It cannot open or edit files. Use a coding agent on top of
Ollama instead, started from the project folder:

```bash
git clone https://github.com/nicdeleon00/comps.git ~/comps
```

```bash
cd ~/comps/web && npm install
```

```bash
cd ~/comps && ollama launch opencode
```

You need Node 22.13 or newer. Skip the clone if you already have the folder, and run `git pull` there instead. Pick a coding model
that supports tools. Set the context length to **64k or more** in the Ollama app's settings: the
default can be as low as 4k, which is too small for this work.

Then paste this as the first message:

> Read HANDOFF.md from "For the model" down and follow it. Then read docs/team/OWNER-TODO.md. Do not
> change anything yet. Tell me in five lines what state the project is in, then wait for me to pick a
> task.

---

## For the model

Comps is a Pokémon card tracking and trading app for the owner and the owner's girlfriend. Work on
one small task at a time. Read a file before you edit it. If you don't know something, say so.

### Layout

| Path | What it is |
|---|---|
| `web/` | Website. Preact, TypeScript, Vite. Published to GitHub Pages. |
| `server/` | Price pipeline. Node and SQLite. Runs in GitHub Actions, not as a live server. |
| `ios/` | iPhone app. SwiftUI, iOS 17+, bundle id `com.comps.scanner`. Built by GitHub Actions. |
| `docs/design/` | Design rules. Read `system.md` before any visual change. |
| `docs/team/` | Owner's checklist (`OWNER-TODO.md`) and future ideas (`NEXT.md`, `ROADMAP.md`). |
| `tools/checks/` | Scripts that measure the real pages in a browser. |

### Rules

1. The repo is **public**. Never commit keys, tokens, emails, or the owner's real collection.
2. Real prices only. Never estimate or invent one. If a price is unknown, show none.
3. The Open TCG API (`https://openapi.tcgtracking.com/v1`, Pokémon is game 3) is the only price
   source. It is free and needs no key. Do not add another source.
4. Never risk the owner's saved cards. Keep the bundle id. SwiftData changes only add. Back up before
   any data change. Never suggest deleting the app.
5. Everything must be free.
6. The design is original. No generic gradients, emoji or filler text.
7. The Raw to Graded feature is hidden on purpose. Do not delete its code.
8. Work on a branch, not on `main`. Do not push, merge or open a pull request unless the owner asks.
9. Do not sign commits as Claude. Older commits carry those lines; new ones should not.
10. Do not start new features unless the owner asks.

### Checking your work

Run after every change:

```bash
npm test
```

```bash
cd web && npx tsc --noEmit
```

Expect 137 server and 30 web tests to pass. Report failures as they are.

Tests do not show how a page looks. Past bugs such as $841.75 showing as "$8" passed every test. For
visual changes, use the browser checks. They need a one-time install:

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
node tools/checks/selftest.cjs
```

```bash
node tools/checks/contrast.cjs https://nicdeleon00.github.io/comps
```

The address can be a local preview instead of the live site. `tools/checks/README.md` explains each
script. If you could not run a check, say so. Never say something looks right without looking. iOS
code only builds on a Mac or in GitHub Actions, so say when an iOS change is unbuilt.

To build the website:

```bash
cd web && VITE_STATIC=1 VITE_REPO="nicdeleon00/comps" \
  VITE_SUPABASE_URL=$(node -p 'require("../supabase/public.json").url') \
  VITE_SUPABASE_ANON_KEY=$(node -p 'require("../supabase/public.json").anonKey') npm run build
```

CI also sets `VITE_BASE=/comps/`. Merging changes in `web/`, `server/` or `extension/` to `main`
publishes the site.

### State on 28 December 2026

Everything started has been merged. The newest iOS build is 1.0.253.

Already done, do not redo: faint text made readable (768 cases), `.faint` replaced by `.muted`, cut-off
prices on Sets, larger tap areas on the website, matching chart heights, the shared iOS sort and
filter button, the scanner zoom buttons, and the early connection to the card-image server.

### Waiting on the owner: ask, do not decide

1. Does tapping just outside the scanner's close button close it? If not, the larger iOS tap areas
   from #242, #249 and #254 do not work and need another method.
2. Should green be used for things that are not money (Deals discounts, "complete" badges, the sale
   tick)? `system.md` says no.
3. On iOS Deals, should "Watching" stay its own tab or go back to a filter chip?
4. How many card rows show under the shorter Collection header? Five tap-area fixes wait on this.
5. Should Collection and Sets keep their filter bar pinned while scrolling, as Market does?
6. Should Sets' sort button and chips, the copies stepper and the scanner's pocket-layout buttons get
   bigger? Each one visibly moves or resizes something.

### The one scheduled follow-up

From about 29 December the "doubtful stock" rule `phantomFloor` has enough history to start flagging
stores. When it does, compare two or three flagged stores with their history by hand. Read
`docs/design/stock-doubt.md` first, and do not change its thresholds without evidence.
