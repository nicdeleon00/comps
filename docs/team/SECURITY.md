# Security notes

Written by the Security agent. Newest first. Each finding has: what, where, how bad (low / medium / high), suggested fix, and status.

## 2026-12-15: audit of website sign-in and sharing, iOS deep links, and the extension

**D1: a `comps://connect` link could take over an account** (high, fixed in PR `agent/security/ios-connect-link`)
- What: any web page, message or QR code could open `comps://connect?url=<site>`. The app switched to that site without asking, took its account server from the site's `config.json`, and would send the saved session (refresh token), synced cards and later the password there.
- Fix: the link now asks first, and a saved session is forgotten on the phone when the site names a different account server.

**S2 (above) is confirmed on the website**
- `SharedCollection.tsx`, `Collectors.tsx` (previews) and the trade pages put the stored `image` straight into `<img src>`, so anyone who opens a share link or Collectors loads the owner's chosen URL.
- Concrete fix (Web): on pages that show other people's cards, build the picture from `card_id` (`tcg:<id>` → `https://tcgplayer-cdn.tcgplayer.com/product/<id>_200w.jpg`, as `server/src/providers/tcgcsv.js` does) and ignore the stored URL. iOS should do the same in `SharedCollectionView` and trading.

**W2 (workflows) matters more than it looked: medium**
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

**W2: every step in "Prices & website" can reach the write token** (medium, open: see the note above about the extension updater)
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

