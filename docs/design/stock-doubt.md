# Stock: hide what's probably not there

Owners after this spec: Web (stock job + website), iOS (app), Security (reports).

## The problem

The Stock page lists anything a store's system says it has. Some of those counts are wrong: a Dollar General showing "3 on hand" of a sold-out product for a week. Today we mark the whole store `Counts often wrong here` in orange and still list everything, so people drive to an empty shelf. The page should show what's probably really there, hide the rest quietly, and say why.

## What counts as "probably not there"

Decided by the stock job, per **stock line** (store + product), and written into `stock.json` as one new optional field on the line: `doubt: { why, days?, reports? }`. It's additive, and old apps ignore it.

| `why` | Rule | Reason line (exact words) |
|---|---|---|
| `stuck` | Exact-count chain, the same count for **3+ days**, on a product fewer than 35 % of the chain's nearby stores carry (today's `learnWrongCounts` test, now per line) | `Same count for 6 days, never sold down` |
| `store` | The store is flagged (`suspect`: learned or listed) and this line isn't `stuck` itself | `This store's counts are often wrong` |
| `reports` | 2+ people said it wasn't there in the last 48 hours (below) and no restock since | `2 people found none here today` (`yesterday`, or `in the last 2 days`) |

If more than one applies, show the first in this order: `reports`, `stuck`, `store`. Real reports beat inference.

A line stops being doubted as soon as its count moves (a sale or a restock), or 48 hours after the last report.

## Website (`Stock.tsx`)

### Hidden by default

- Doubted lines are left out of both views (By store and By product) and out of the counts in the header. Push alerts skip `stuck` and `store` doubt only. Reports alone never stop an alert (see below).
- The store-level orange `Counts often wrong here` goes away. The per-line reasons replace it, so the page stops shouting.

### "Show N hidden"

- One per card (store or product), at the bottom of the card, only when that card has hidden lines: a text button in `--t-sub`, `--label-2`, full width, 44 px tall, left-aligned:
  `Show 2 hidden`
  Expanded, it becomes `Hide 2`. The state is per card, and not remembered.
- If **every** line in a store is doubted, the card stays in the list collapsed to its header plus `Show 3 hidden`, and drops below the stores with real stock.
- Page level: none. Per card keeps it next to what it hides. No banner and no toggle in the toolbar.

### A hidden line, shown

- Same row layout, with `opacity: .6` on picture and name. The status pill becomes grey (`--fill-2`, `--label-2`) with the word `Doubtful`.
- Under the name, in place of the "since" line, one line in `--t-sub` `--label-2`: the reason, for example `Same count for 6 days, never sold down`.
- No icon and no colour. The words do the work.

### "Not there" report

On every **visible, in-stock** line, a quiet text button after the since-line: `Not there?` (`--t-caption`, `--label-2`, underline on hover, 44 px tap area made with padding).

- Tap: confirm inline (no modal). The row's right side becomes `Report it wasn't on the shelf?` with the buttons `Report` (accent text) and `Cancel`.
- After: `Thanks. Others will see this.` for 3 seconds, then the button reads `Reported` (disabled) for that line for 24 hours on this device.
- **Signed in only**, so it can't be spammed for free. Signed out, the button reads `Not there? Sign in to say so` and links to `/settings#account`.
- One report per person per store + product per 24 hours. Reporting a line you reported already does nothing.

## iPhone app (`StockView.swift`, `StockStoreView.swift`)

- The same hiding, with the same reason words.
- Per section: a `Button("Show 2 hidden")` row at the end (`.subheadline`, `.secondary`) that toggles.
- Hidden rows when shown: `.opacity(0.6)` on picture and name, a grey `Doubtful` capsule, and the reason as `.footnote` `.secondary`.
- `Not there?`: a swipe action on in-stock rows (`.swipeActions { Button("Not there") }`, grey tint) plus the same item in the row's context menu. It confirms with `.confirmationDialog("Report it wasn't on the shelf?", …)` and the buttons `Report` / `Cancel`. Signed out: the action opens sign-in.

## How reports work (free, for Web and Security)

- Supabase free tier: a new table `stock_reports (user_id, store_id, product_id, created_at)`, RLS on, **no select policy** for anyone. A unique key on (user, store, product, day) stops repeats.
- **Insert only through `report_not_there(store_id, product_id)`.** It's a `security definer` function with `set search_path = public`, `execute` granted to `authenticated` only. It:
  - **Counts only established accounts:** at least 3 days old, with a confirmed email (`auth.users.created_at`, `email_confirmed_at`, read inside the function). Otherwise it returns ok but stores nothing, so the reporter gets no hint.
  - Checks `store_id` / `product_id` against the exact formats the stock job writes (e.g. `^(dg|bestbuy):[A-Za-z0-9-]{1,40}$`), not just their length.
  - Caps each user at **10 reports a day** and **3 per store a day**. The limit message only appears when a real limit is hit.
  - Deletes rows older than 7 days as it goes, to stay small.
- **Reading counts:** `stock_report_counts()` is `stable`, with `set search_path = public` and `execute` granted to `anon`. It returns only lines with **2+ reports in the last 48 hours** (`store_id, product_id, n, last_at`), capped at 5,000 rows, and never user ids. The stock job uses it to set `doubt.reports`.
- **Reports never silence alerts on their own.** A line doubted only for `reports` is hidden on the page, but its first-time restock alert still goes out. Alerts skip only `stuck` and `store` doubt, which come from our own data. That way two throwaway accounts can't hide restocks from alert users.
- The job runs every 15 minutes already, so a report shows up for everyone within about 15 minutes. The reporter sees `Reported` at once.

## Empty, loading, error, offline

| State | What shows |
|---|---|
| Everything nearby is doubted | The usual empty state, but the body is `Nothing we'd trust within 15 miles. 4 hidden: tap a store to see why.` Cards are collapsed with `Show N hidden`. |
| Report fails (offline or error) | The row returns to normal, with `Couldn't send. Try again.` in `--down` for 3 seconds. |
| Report limit hit (10 a day, or 3 at one store) | `That's enough reports for today. Thanks.` |
| Old `stock.json` without `doubt` | Everything shows as today, with no hidden lines. |

## Done when

- [ ] `stock.json` lines carry `doubt` per the table, with tests for `stuck`, `store`, `reports` and the precedence order.
- [ ] Web and iOS hide doubted lines, show `Show N hidden` per card or section, and show the exact reason line on each.
- [ ] Signed-in users can report `Not there?` with the confirm. A second person's report hides the line on the next check.
- [ ] `stuck`/`store` lines never trigger push alerts, and lines doubted only by reports still do.
- [ ] No user ids leave the database. The report table has no select policy.
- [ ] Screenshots at 390 px and desktop, light and dark, on a side branch.
