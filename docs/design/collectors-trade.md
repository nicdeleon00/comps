# Collectors and Trade as one area

Task: owner direction 2026-12-16, call 3. Owners after this spec: Web, iOS. Follows `navigation.md` (place 4, `Collectors`). The switch of the bar itself ships with the navigation release; this spec says what's inside.

## What exists today

Two entries, three directories:

1. **Collectors** (`/collectors`, `CollectorsView`): people who listed a shared-collection link. Tiles open the shared collection (`/s/<token>`). A tile already says when the person also trades (`Collector.trader`, `handle`).
2. **Trade** (`/trade`, `TradeView`): sub-tabs `Traders`, `My list`, `Offers`. `Traders` is a second directory of trade profiles. A trader opens `/trade/u/<handle>` (cards for trade, wanted, collection).
3. Each links to the other with a button (`Browse collectors`, `Collectors`). Two people lists, two profile pages, two sets of wording.

## The area

One place, `Collectors`. Sub-tabs (same component as everywhere, `navigation.md`): `People` `My list` `Offers`.

| Sub-tab | What | Replaces |
|---|---|---|
| `People` | One directory of collectors and traders | Collectors directory + Trade → Traders |
| `My list` | What you trade and what you want | Trade → My list (unchanged) |
| `Offers` | Offers and their messages, one thread per offer | Trade → Offers (unchanged) |

Header actions: `List my collection` (as today) and your avatar button `@handle` that edits your profile. Nothing else.

## People

One list. A **person** is whoever has a listed shared collection **or** a trade profile **or** both.

- Search box: `Find a collector` (matches name, handle, area).
- Filter chips: `All` · `Trading` (has a trade profile with cards for trade) · `Has a collection` (listed a shared link). A person with both shows under both.
- Row / tile:
  - avatar, name, `@handle · area`
  - a short line: `1,204 cards · 36 for trade` (only the parts that exist)
  - up to 4 preview card thumbnails
  - small tags: `Trades` when they have a profile, `Collection` when they have a link. No other badges.
- Tap anywhere → **the profile** (below). Never straight into a shared collection.
- Sort: most recent activity first.
- Merge rule (for Web/iOS): the same person is matched by `handle`. People with a link but no profile have no handle and are shown by the name on their link. No data changes: this is a read-side merge of `find_collectors` and the traders list.

## Profile

One page replaces `/s/<token>` for browsing, and `/trade/u/<handle>`. Header: avatar, name, `@handle`, area, bio. Under it a segmented control, up to 3 options depending on what the person has:

`For trade` · `Wanted` · `Collection`

- `For trade` / `Wanted`: the grid they have today. `Make an offer` is the primary button in the header, and the sticky bottom bar when cards are picked: `Offer for 3 cards`.
- `Collection`: only when they shared it. Same grid and rules as the shared collection page today (what they chose to show: values and trade flags are theirs to hide).
- Nobody sees anything they didn't already see: sharing switches and privacy rules are unchanged.
- Your own profile: the same page, with `Edit profile` and `Edit my list` instead of `Make an offer`.
- Default segment: `For trade` if they have cards listed, else `Collection`, else `Wanted`.
- Empty (a person with nothing listed): `Nothing listed yet.` and the `Make an offer` button stays: `You can still make an offer and ask for any card.`

### Make an offer

The same offer sheet as today: `You give`, `You get`, cash (`No cash` `I add cash` `I ask for cash`), a note, `Send offer`. After sending, go to `Offers` → `Sent` with the new offer open. A toast: `Offer sent to @handle`. Nothing in the sheet changes.

### Not signed in

Browsing `People` needs an account: being listed means other collectors can find you, not that your
card count is on the open web, and `find_collectors` is granted to `authenticated` only. Signed out,
the page says `Sign in to look through collectors`. A share link someone sent you still opens signed
out, through `shared_profile` / `shared_cards`, which stay open to `anon`. `Make an offer`, `My list` and `Offers` show `Sign in to trade.` with a `Sign in` button. A signed-in person with no profile sees the same profile form as today before `My list` or `Make an offer`, labelled `Pick a name other collectors will see.`

## Offers

Unchanged inside: `Received` `Sent` `Past`, one thread per offer, counter, accept, decline, messages in the thread. The `Offers` sub-tab carries the count of offers waiting on you; `Collectors` in the bar shows the same count (the badge from `navigation.md`).

## Paths and links (nothing breaks)

Old links keep working through redirects, web and iOS (`comps://`):

| Old | New |
|---|---|
| `/trade` | `/collectors/offers` for a signed-in person with offers waiting, else `/collectors` |
| `/trade?tab=list` | `/collectors/list` |
| `/trade?tab=offers` | `/collectors/offers` |
| `/trade/u/<handle>` | `/collectors/@<handle>` |
| `/collectors` | `/collectors` (People) |
| `/s/<token>` | keeps working as a public page, and a signed-in visitor sees the profile above for it |

Shared links people already sent (`/s/<token>`) must open exactly what they opened before. Notifications and `ntfy` messages about offers link to `/collectors/offers`.

## No data loss

- No table, column or RPC changes. `traders`, `trade_cards`, `trade_offers`, `trade_messages`, `collection_shares` are read and written exactly as today.
- Only screens, paths and names move. Every existing offer, message, trade list and shared collection shows up in the new place.
- Test (Web and iOS): load a copy of real data with one open offer, one countered offer with 3 messages, a trade list of 5 cards and a listed collection; compare counts before and after the switch.

## Wording

| Where | Text |
|---|---|
| Place and page title | `Collectors` |
| Sub-tabs | `People` `My list` `Offers` |
| Search | `Find a collector` |
| Empty directory | `Nobody's listed yet.` and `List my collection` |
| Empty search | `Nobody by that name.` |
| Offer button | `Make an offer` |
| Sent toast | `Offer sent to @handle` |
| Signed out | `Sign in to trade.` |

The word `Trade` stays only inside sentences (`For trade`, `Sign in to trade`). It is no longer a place, tab or page title.

## States

| State | What shows |
|---|---|
| Loading | Row shimmers at final size. |
| Error | `Couldn't load collectors.` and `Try again`. |
| Offline | Last loaded list, with `Saved list. Offers need a connection.` Offer sending is disabled. |
| Accounts off (self-hosted) | `Collectors isn't available here.` |

## Done when

- [ ] One entry, `Collectors`, in the sidebar and the tab bar; no `Trade` entry.
- [ ] `People` is one list; a person with a link and a profile is one row.
- [ ] One profile page; every shared link and `/trade/u/<handle>` opens it with the same content as before.
- [ ] Offers, messages, trade lists and shared collections are identical before and after (test with a data copy).
- [ ] All old paths and `comps://` links redirect. Offer notifications link to `Offers`.
- [ ] Waiting-offer count on `Collectors` and on `Offers`.
- [ ] No new tables or columns.
- [ ] 320–430 px, light and dark, large text.

## What can go on a trade list

- **For trade** takes only cards you have scanned into your collection. The one way in is
  `Add from my collection` (or `List my whole collection`), on the website and in the app alike.
  Nobody should be able to offer for a card you never had, so there is no "any card" way in.
- **Wanted** is the opposite: `Add a card` searches the whole card list, because a want is by
  definition a card you don't have.
- Removing a card from your collection doesn't take it off the list on its own; take it off there.
