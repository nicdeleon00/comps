# Security notes

Written by the Security agent. Newest first. Each finding has: what, where, how bad (low / medium / high), suggested fix, and status.

## 2026-12-19: review of the Open TCG API pricing code (#120, #122, #127, #128)

Result: **OK, nothing blocking.** Read by the Manager session at the owner's request; the Security agent can still add to it.
- Requests go only to `openapi.tcgtracking.com/v1` (the base can be changed only through an environment variable on the runner). Set ids are checked as integers before they are put in a URL. No key, token or secret is sent or stored.
- Text kept from the API is length-limited (variant names about 40 characters, names 200, the ETag a string up to 200). The owner chose no limit on response size and no price ceiling; prices must still be real positive numbers.
- Pictures are rebuilt from the product id on the TCGplayer image host, never taken from the API's URL.
- A failed or slow API call never fails the refresh or deletes data; the refresh stops after 20 minutes and picks up next run.
- The old price sources (Cardmarket via TCGdex, PriceCharting) and their stored rows are gone (#128). Nothing else wipes data.
- Still open from before: S2 and W2 (T27).

## 2026-12-15: shared phones and browsers (found reviewing #59)

**B1: one person's synced data can end up in the next person's account** (low, partly fixed)
- What: on the first sync in a browser or phone, local data is merged into the account. That's meant for cards added while signed out. But if person A's data is still there when person B signs in, it merges into B's account.
- Website: sign-out clears cards and watchlist (`forgetLocalData`), and now settings too, which will hold the price-alert topic (PR `agent/security/signout-settings`). Still open: when a refresh token stops working, `supabase.ts` signs the person out (`store(null)`) without clearing local data.
- iPhone watchlist: fixed in #59 (the local copy remembers its owner). Still open: check `CollectionSync` (cards) on the phone the same way.
- Fix for what's left: record the last owner's user id with local data (web `syncState().userId` already exists). On a first sync for a **different** user, drop local data instead of merging. Merge only data that was never synced to any account.

## 2026-12-15: review of `scripts/apply-schema.mjs` (live database changes)

What's good: every public table is copied into the private `comps_backup` schema first, with access revoked from `anon`/`authenticated`. The website and app can't reach that schema, because only `public` is served. `schema.sql` runs in one transaction, so a failure changes nothing. The only values put into SQL are a hex hash and table names read from `pg_tables`. The token never touches the repo or the log, and a row-count check runs afterwards.

**A1: every agent session can run any SQL on the live database** (high, accepted risk, mitigated by rule)
- What: the Management API credential is injected by the environment's proxy for **every** request to `api.supabase.com`, from any session in this environment: Web, iOS, UI/UX and Security as well as the Manager. That endpoint runs any SQL as the database owner, bypassing row security. It can read every user's cards, emails (`auth.users`) and trade messages, or drop tables. A session tricked by untrusted text (a PR comment, a web page, a listing title) could use it. Only the Manager needs it, right after a merge.
- Status: accepted for now to keep the owner hands-off. RULES.md says only the Manager runs `scripts/apply-schema.mjs`, and no agent sends any other query to production. Security flags any session or PR that calls `api.supabase.com` outside that script.
- Fix when possible: give the credential only to the environment the Manager runs in (a separate environment for the other agents, without `api.supabase.com`). Better still, use a token scoped to this one project if Supabase offers one. This is an environment setting, so only the owner can change it.

**A2: three full backups can fill the free database** (medium, fixed in b420d13: refuses when database + backup would pass 350 MB)
- What: each run copies every table, including `market_listings` (up to 50,000 rows) and all users' cards. With 3 kept, the database can approach 4× its data size, and the free plan stops at 500 MB.
- Fix: back up only the user tables (`holdings`, `user_data`, `traders`, `trade_cards`, `trade_offers`, `trade_messages`, `collection_shares`). Check `pg_database_size(current_database())` first and stop with a clear message if a backup would pass ~350 MB. Keeping 2 is enough.

**A3: backups outlive deleted accounts** (low, fixed in PR `agent/security/backup-expiry`: backups older than 14 days are dropped on every run)
- What: when someone deletes their account, their rows are deleted from `public` but stay in the backups until 3 more schema changes have run, which could be months.
- Fix: also drop backups older than 14 days on every run, whatever the count.

**A4: nothing stops a destructive schema change** (medium, fixed in b420d13: unmarked destructive lines are refused)
- What: merged `schema.sql` is now applied without a person looking at it. The backup helps, but a `truncate`, `drop table`, `drop column` or `delete` on a user table would still run.
- Fix: before applying, refuse (exit 1) if `schema.sql` matches `truncate|drop\s+(table|column|schema)|delete\s+from|alter\s+table\s+\S+\s+drop`. Allow only the existing `drop table if exists public.drop_events, …` line (removed features) through an exact allowlist. Security reviews every `schema.sql` PR with this in mind.
- Approved markers (b420d13): the `market_listings` / `market_report_log` cleanup deletes inside `report_listings`, and the removed-features `drop table if exists` line.
- Gap left: the check reads one line at a time, so a statement split across lines (`drop` on one, `table` on the next) or `drop policy`/`drop function` isn't caught. Reviews must still read every `schema.sql` diff.

## 2026-12-15: audit of website sign-in and sharing, iOS deep links, and the extension

**D1: a `comps://connect` link could take over an account** (high, fixed in PR `agent/security/ios-connect-link`)
- What: any web page, message or QR code could open `comps://connect?url=<site>`. The app switched to that site without asking, took its account server from the site's `config.json`, and would send the saved session (refresh token), synced cards and later the password there.
- Fix: the link now asks first, and a saved session is forgotten on the phone when the site names a different account server.

**S2 (above) is confirmed on the website** (website fixed in PR `agent/security/others-images`; iOS still open)
- `SharedCollection.tsx`, `Collectors.tsx` (previews) and the trade pages put the stored `image` straight into `<img src>`, so anyone who opens a share link or Collectors loads the owner's chosen URL.
- Concrete fix (Web): on pages that show other people's cards, build the picture from `card_id` (`tcg:<id>` → `https://tcgplayer-cdn.tcgplayer.com/product/<id>_200w.jpg`, as `server/src/providers/tcgcsv.js` does) and ignore the stored URL. iOS should do the same in `SharedCollectionView` and trading.

**W2 (workflows) matters more than it looked: medium** (updater side fixed in PR `agent/security/updater-trust`: file types and sizes capped, no downgrades, and an update that asks for new sites or permissions needs an explicit click)
- The extension's updater (`extension/update.js`) installs whatever version the GitHub Pages site publishes. It runs on people's Facebook pages, with permission to write. The updater itself is careful: it asks once, checks file names (no `..`), checks the manifest name and version, and writes the manifest last.
- But any step in "Prices & website" that can push `gh-pages` (see W2) can change the extension code people install. Fixing W2 protects extension users too.

**E1: the extension's website bridge also runs on `localhost`** (low, open)
- `bridge.js` is injected into every `http://localhost/*` and `http://127.0.0.1/*` page, so any local web app could start or stop a Marketplace scan or clear the saved deals.
- Fix: keep the localhost matches out of the published `manifest.json` (development only).

**E2: extension host permission covers every Supabase project** (low, open)
- `https://*.supabase.co/*` is wider than needed. Name our own project's host.

**Checked and fine:**
- The website keeps the session in `localStorage`, which is normal for a site without a server. It's only at risk if the site has an XSS hole, and none was found: the only raw HTML is the QR code SVG, built from numbers.
- Share codes, trader handles and listing links are all limited to fixed patterns before they reach a URL.
- `comps://share/<code>` only accepts a 32-character hex code.
- The extension's page messages check the sender and the listing fields, and no `innerHTML` is used.
- A suggestion for the owner (Supabase → Authentication): require passwords of 8+ characters (the default is 6).
## 2026-12-15: audit of the GitHub workflows (T7)

No secret is ever echoed. `config.json` holds only the public Supabase URL and anon key, and the server masks keys in `settings.public()`. There is no `pull_request_target`. No `${{ github.event.* }}` or free-text input reaches a `run:` line: inputs go through `env:`, and the `--force` expression only ever produces a fixed string. All actions are GitHub's own (`actions/*`) on version tags, and no third-party actions are used.

**W1: iOS pull-request builds get a write token** (low, open)
- What: `ios.yml` sets `contents: write` for the whole workflow, so PR builds run the branch's code with a token that can write. Fork PRs get a read-only token anyway, and anyone who can push a branch here can already write, so the real risk is small.
- Fix: give the build job `contents: read`, and move "Publish release" into a second job that `needs: build`, runs only on `main`, has `contents: write` and downloads the IPA artifact.

**W2: every step in "Prices & website" can reach the write token** (medium, fixed in PR `agent/security/pages-token`: checkout no longer saves the token, and only the 4 steps that call `gh` or push get `GH_TOKEN`; same for "Nearby stock")
- What: `actions/checkout` saves the token in `.git/config`, and `GH_TOKEN` is set for the whole job. A bad npm package installed by `npm --prefix web ci` could push to the repo. (The price keys are now limited to their own step; see below.)
- Fix: `persist-credentials: false` on checkout, `GH_TOKEN` only on the steps that call `gh` or push, and `npm ci --ignore-scripts` if the web build doesn't need install scripts.

**Fixed in PR `agent/security/workflow-secrets`:**
- "Server & web" (which runs PR code) and "Store rescue test" now have a read-only token. Before, they used the repository default.
- The PokemonPriceTracker, PriceCharting and eBay keys are now given only to the "Refresh prices" step. Before, every step had them, including npm installs and the website build.
- "Nearby stock" and "iOS screenshots" pass the token through `env:` instead of pasting `${{ github.token }}` into the script.

## 2026-12-15: audit of `supabase/schema.sql` (T3)

RLS is on for every table. Every `security definer` function sets `search_path`. The functions anyone without an account can call (`report_listings`, `shared_*`, `find_collectors`, `keepalive`) only return what they're meant to. No secrets were found. The `LIKE` search in `find_collectors` escapes its wildcards correctly.

**S1: no size limits on a person's cards or settings** (medium, fixed in PR `agent/security/size-caps`)
- What: `holdings` text columns (notes, name, image…) and `user_data.watchlist`/`settings` have no length limit. One free account could save 20,000 cards with megabytes of notes each, and sign-ups are free. That could push the database past the free 500 MB.
- Where: `holdings` table and `upsert_holdings`; `user_data` table.
- Fix: in `upsert_holdings`, cut text fields to a sane length with `left()` (e.g. notes 2,000, other text 300). Add a trigger on `user_data` that rejects values over about 256 KB. Don't add table constraints, because existing rows might break sync. This touches `holdings`, so it needs a Manager task with a backup and a migration test (RULES 1).

**S2: card images are any URL, and strangers load them** (low, open)
- What: `holdings.image` and `trade_cards.image` can point to any server. Share links, Collectors previews and trade lists show them to other people. Someone could use their own server's image to log viewers' IP addresses.
- Fix: only load card images from the card-image hosts we use (website and iOS), or check the prefix in the save functions. I'll check this when I audit the website's sharing.

**S3: anyone can change a shared marketplace listing** (low, open)
- What: `report_listings` lets any caller overwrite an existing listing's title, price and status, for example marking a real deal as sold. One sender can also use up the 20,000-an-hour budget for everyone. The links can't be redirected, because they're rebuilt from the listing number.
- Fix (if this becomes a problem): only let an update change status and price, not the title. Give each caller a share of the hourly budget, for example by hashed IP through a server endpoint.

**S4: some free-to-call functions have no cost cap** (low, open)
- What: `find_collectors` adds up the whole collection of every listed link on each call. `shared_cards` can return up to 20,000 rows. Supabase's statement timeout bounds this, but heavy use could slow the free database.
- Fix: keep per-link counts in `collection_shares` (updated on sync) if Collectors grows.

**S5: owners can pick their own share-link code** (low, fixed in PR `agent/security/share-columns`)
- What: the "own links edit" policy lets an owner change `token` (and `views`, `revoked`) directly, for example to an easy-to-guess code. It only affects their own link.
- Fix: column-level grants so owners can update only `title`, `show_values`, `show_trade`, `hidden` and `listed`.

**S6: trading exposes account ids to signed-in users** (info)
- `traders.user_id` and `trade_matches()` return user ids. Offers need them, and they're random UUIDs with no email attached. This is noted against RULES 8 ("no user ids in what they return") but needs no change for now.

**Fixed in PR `agent/security/schema-limits`:**
- Without an account, anyone could fill the database by sending made-up marketplace listings. There was an hourly cap but no overall cap, so about 85 hours of junk would pass 500 MB. Listings are now capped at 50,000.
- Signed-in users could send unlimited trade messages and backdate them. There is now a limit of 100 an hour per person and 1,000 per offer, and the send time is always set by the server.

