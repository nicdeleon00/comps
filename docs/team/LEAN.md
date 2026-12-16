# Lean mode

The owner's usage is limited. Every run must be cheap. These rules beat anything slower in the other team docs.

1. **No helper agents.** Never use the Agent tool. Do the work yourself.
2. **No chatter.** Never message another session. Coordinate only through `BOARD.md` (Manager writes it), PR titles and PR comments.
3. **Cheap exit.** Start by listing open PRs (`gh api repos/nicdeleon00/comps/pulls?state=open`) and reading `BOARD.md`.
   - Security: no PR without a review newer than its last commit → end the run now. Audit only when there are no PRs to review, and only one area.
   - Manager: nothing mergeable and the board is current → end the run now, no ping.
   - Workers: nothing assigned to you → end the run now.
4. **One task per run** (two only if both are tiny). Open the PR and stop. Don't wait for CI in a loop: look at the check once at the end of the run; the next run fixes failures.
5. **Read little.** Use grep and line ranges. Read a design spec only when your task uses it.
6. **No polling, no `send_later`, no sleep loops.** The schedule is the clock.
7. **Screenshots** only for visible changes, one dispatch per PR.
8. **Order of the day (UTC):** Web 04:11, iOS 04:37, UI/UX 03:41 (Mon/Wed/Fri), Security 06:19, Manager 08:23. Later runs see what earlier ones opened.
9. **Manager pings** only when something shipped.

## What's next, in order

The owner's newest calls are in `docs/team/DIRECTION.md` and come first.

- **Web:** finish binders (#85, T32) → profit/loss (T34) → sealed products (T36) → watchlist alerts follow-ups (T25).
- **iOS:** Jumbo cards (T10) → binders (T33, after T32's schema is applied) → profit/loss (T35).
- **UI/UX:** start with `docs/team/DIRECTION.md` (owner calls: one chart style, Master Set values, Trade folded into Collectors, clearer Sets vs Master Sets), then the design system on remaining screens.
- **Security:** review PRs; audits only when idle.
