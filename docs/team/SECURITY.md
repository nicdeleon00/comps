# Security notes

Written by the Security agent. Newest first. Each finding has: what, where, how bad (low / medium / high), suggested fix, and status.

## 2026-12-15: audit of `supabase/schema.sql` (T3)

RLS is on for every table. Every `security definer` function sets `search_path`. The functions anyone without an account can call (`report_listings`, `shared_*`, `find_collectors`, `keepalive`) only return what they're meant to. No secrets were found. The `LIKE` search in `find_collectors` escapes its wildcards correctly.

**S1: no size limits on a person's cards or settings** (medium, open)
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

