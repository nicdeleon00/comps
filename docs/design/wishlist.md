# Wishlist with price alerts

Task: T19. Owners after this spec: Web (website, alert job), iOS (app), Security (review of the alert job).

## The problem

1. **A target price does nothing unless you look.** The website's Watchlist has a target per card and flags `At target`, but only when you open the page. People want to be told when a card they want gets cheap enough.
2. **The iPhone app has no watchlist at all.** You can't mark a card you want from the phone, though watched cards already sync through the account (`user_data.watchlist`).
3. **The watch sheet suggests a made-up target.** The target field's placeholder is 85% of the market price. That looks like a price we worked out, and it isn't one.

## Decisions

- **Name: keep "Watchlist".** It's already the name on the website, in the owner notes and in synced data. In the UI a watched card is "on your watchlist", and the file is `wishlist.md` only because that's the task's name. No rename.
- **Alerts go through ntfy, as the stock alerts do.** It's free, and the user installs the ntfy app and subscribes to their own topic. No paid push service and no Apple push setup.
- **Alerts need an account.** A signed-out watchlist lives only in that browser, so nothing can check it. Signed-in watchlists sync to `user_data` and can be checked after each price refresh (the "Prices & website" run, 4 times a day).
- **One price, said plainly.** We alert on the printing's **raw market price (Near Mint)**, the big number on the card page. No graded or condition alerts in this version (see "Later").
- **Alerts fire once per crossing.** We alert when the price goes from above the target to at or under it. We don't alert again for that card until the price has been back above the target. At most one alert message per person per run, listing every card that crossed.

## Website

### Watch sheet (card page star → `Watch this card`)

Current: `CardPage.tsx`, the `sheet === 'watch'` block.

- Title: `Watch this card`
- Intro (muted, 14 px): `Watched cards are checked for live listings first. Set a target to be told when the price gets there.`
- Field: `Target price (optional)` with `MoneyInput`. **Placeholder empty** (remove the 85% suggestion). Under it, the hint (`Field` `hint`): `Today: $195.89 market, raw · Near Mint`.
- New switch, only shown when a target is typed: `Alert me when it's at or under this price`. It's on by default once a target is set.
  - Signed out: the switch is disabled with the hint `Sign in to get alerts.` plus a `Sign in` link (`/settings#account`).
  - Signed in but no alert topic yet: the switch still works, and under it a link: `Set up alerts in Settings`.
- Buttons: `Stop watching` (when already watched, red, left), `Cancel`, `Save`.
- Toasts: `Added to watchlist` · `Watchlist updated` (editing) · `Stopped watching`.

### Watchlist page (`Watchlist.tsx`)

- The header line stays: `12 cards · 2 at or under target · checked for live listings first`.
- Each row gets a bell after the badges when its alert is on: a new `IconBell` in `icons.tsx` (same 1.6 stroke style as `IconStar`), 14 px, `--label-2`, with screen-reader text `Alert on`. No bell when it's off.
- The target column (`w-target`) is unchanged: `$180` / `8% above` / `under target` / `no target`.
- Tap the target column to open the same watch sheet. Today only the ✕ is tappable there.
- Banner above the list, shown only when the watchlist has at least one alert and alerts aren't set up (no topic, or signed out). It uses the existing `.card`/panel style:
  - Signed out: `Alerts need an account. Sign in to be told when a card hits its target.` [`Sign in`]
  - No topic: `Alerts are on for 3 cards, but nowhere to send them yet.` [`Set up alerts`]
- Empty state is unchanged, except the body reads: `Watch cards you want to buy. Set a target price and Comps can tell you when it gets there.`

### Settings → new section "Price alerts"

It goes under the account section, so it's only shown when signed in. Signed out, it shows one line: `Sign in to get price alerts.`

1. Steps (numbered, 14 px):
   1. `Install the free ntfy app on your phone.`
   2. `Tap +, and subscribe to your alert topic below.`
2. Field `Alert topic` (text, monospace), with the button `Make one` beside it. That fills in `comps-` plus 16 random lowercase letters and digits, using `crypto.getRandomValues`.
   - Hint: `Anyone who knows this name can read your alerts, so keep it hard to guess.`
   - Validation: 8–64 characters, letters, digits, `-` and `_` only. Otherwise the error is `Use 8–64 letters, numbers, - or _.`
3. Button `Send a test alert`. It sends a test message straight from the browser to ntfy. The success toast reads `Test sent. Check the ntfy app.`, and the failure message reads `Couldn't reach ntfy. Check your connection and try again.`
4. Switch `Price alerts` (on/off for all cards), default on once a topic is saved.
5. Note (faint, 12.5 px): `Prices are checked 4 times a day. You'll get one message per check, listing every card that reached its target.`

Storage: `settings.alertTopic` (string) and `settings.alerts` (boolean) in the synced settings. Per card: `alert: true|false` on the watchlist item. All three are additive, optional and default off. No other data changes.

## iPhone app

### Card page (`CardDetailView.swift`)

- Toolbar: a star button (`star` / `star.fill`), with the accessibility label `Watch` / `Watching`. It opens the same sheet as the website, as a `.sheet` with the medium detent. A `Form` holds:
  - Section with no header: the card's name and `Today: $195.89 market, raw · Near Mint`.
  - `Target price` (`TextField`, `.decimalPad`, empty placeholder `Optional`).
  - `Toggle("Alert me when it's at or under this price")`, only shown with a target. When signed out it's disabled, with the footer `Sign in to get alerts.`
  - A destructive `Stop watching` button when already watched.
  - Toolbar: `Cancel`, `Save`.

### Where the watchlist lives: Deals tab

The Deals tab is about buying, so the watchlist goes there. `ChipBar` gets a first option `Watching (12)` ahead of the deal kinds. The count is hidden at 0.

- Rows: `CardRow` with a trailing column: market price, then `Target $180` or `No target` (`.caption`, `.secondary`). The row gets an `At target` badge (accent) when the price is at or under the target, and `bell.fill` (12 pt, `.secondary`) when its alert is on.
- Swipe to remove (`Stop watching`). Tap opens the card.
- Empty: `ContentUnavailableView("Nothing watched yet", systemImage: "star", description: Text("Tap the star on a card to watch it and set a target price."))`.

### Settings → "Price alerts"

The same steps, field, `Make one`, `Send a test alert`, switch and note as the website, in a `Form` section. Also an `Open ntfy` button when the app is installed (`ntfy://` URL scheme; hide it if `canOpenURL` fails).

## The alert message

Sent by the alert step after each price refresh, one message per person per run:

- **Title:** `1 card reached your target` / `3 cards reached your target`
- **Body:** one line per card, at most 5, then `+2 more`:
  `Umbreon VMAX 215/203 · $1,980 (target $2,000)`
  Jumbo cards add ` · Jumbo` after the number.
- **Click:** opens the website's Watchlist page (`/watchlist`).
- **No tags and no emoji** (RULES.md, Quality bar). ntfy turns tags like `chart_with_downwards_trend` into emoji, so send none. Priority 3 (default), so it isn't louder than stock alerts.

No user name, email or account id goes into the message or the topic.

## How the check works (for Web and Security)

The UX constraints and the security limits the job has to meet. Web builds it and Security reviews it:

- It runs as its own step after the price refresh in the existing workflow, on the free tier only.
- **One narrow function, not broad access.** The job reads through **one** `security definer` function, for example `due_price_alerts()`:
  - `set search_path = public`, with `execute` granted only to `service_role` and revoked from `public`, `anon` and `authenticated`.
  - It returns only the topic plus the cards that crossed (name, number, price, target). Never user ids, emails or whole `user_data` rows.
  - A second function records "already alerted" state.
  - The job calls nothing else.
- **Alert state lives in its own table**, with RLS on and no policies for `anon`/`authenticated`, keyed by user and card, added through `supabase/schema.sql`. It's never written into `user_data`, because sync there is newest-wins and the job would overwrite users' edits.
- **The key:**
  - How the key gets into Actions is decided in the Web PR that builds the job, with Security review.
  - It's set as `env` on the alert step only (never job-wide). That step runs no `npm install`/`ci` and no build, just `node` on repo code with no new dependencies. The key is never echoed.
  - No agent copies keys around through `api.supabase.com`.
  - If an owner step is truly unavoidable, it goes in OWNER-TODO and names the secret (e.g. `SUPABASE_SERVICE_KEY`).
- **Caps:**
  - At most 1 message per user per run and at most 500 messages per run.
  - Stop on the first ntfy `429`.
  - Check every topic server-side against `^[A-Za-z0-9_-]{8,64}$` before sending, since `settings` is user-written JSON.
- Only users with `settings.alerts = true` and a valid `alertTopic` are included.
- Never put topics, user ids or alert state in the published `data` files or the run log. The log says only counts: `alerts: 4 sent, 9 cards`.

## Loading, empty and error

| State | What shows |
|---|---|
| Watch sheet while card detail loads | The existing skeleton; the star is disabled until the detail is in. |
| Saving fails (offline) | Toast `Couldn't save. Try again when you're online.`, and the sheet stays open. |
| No market price for the card | The target can still be set. The hint reads `No market price yet`. The alert fires once a price exists and is at or under the target. |
| Test alert fails | `Couldn't reach ntfy. Check your connection and try again.` |
| Topic invalid | Field error `Use 8–64 letters, numbers, - or _.`; `Save`/`Send a test alert` disabled. |
| Alerts on, no topic | Watchlist banner `…nowhere to send them yet.` [`Set up alerts`] |

## Later (not in this spec)

- Graded-price and condition-price targets.
- "Tell me if a card I own moves ±10%" (roadmap).
- Alerts for live listings under target (eBay / Marketplace), once their prices are reliable enough to push.

## Done when

- [ ] The web watch sheet has an empty target placeholder, the `Today: …` hint and the alert switch with the signed-out and no-topic states above.
- [ ] The web Watchlist shows bells, opens the sheet from the target column, and shows the right banner.
- [ ] Settings has "Price alerts" on web and iOS: `Make one` makes a 16-character random topic, the test alert works, and validation uses the exact wording above.
- [ ] iOS has the star on the card page, the same sheet, and `Watching` as the first Deals chip, with the empty state.
- [ ] After a price refresh, a signed-in user with alerts on gets one ntfy message listing the cards that crossed their target. No second message comes until a card goes back above its target and crosses again.
- [ ] No topic, user id or alert state in the published data or logs. `user_data` is never written by the job.
- [ ] The job reads only through `due_price_alerts()` (granted to `service_role` only), the key is on the alert step alone, and the caps (1 per user, 500 per run, stop on 429, topic regex) are in place and tested.
- [ ] Screenshots at 390 px and desktop (web) and on iPhone, light and dark, including the largest text size for the iOS sheet. Screenshots go on a side branch, not `main`.
