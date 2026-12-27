# Stock: hide what's probably not there

Owners after this spec: Web (stock job + website), iOS (app), Security (reports).

## The problem

The Stock page lists anything a store's system says it has. Some of those counts are wrong: a Dollar General showing "3 on hand" of a sold-out product for a week. Today we mark the whole store `Counts often wrong here` in orange and still list everything, so people drive to an empty shelf. The page should show what's probably really there, hide the rest quietly, and say why.

## What counts as "probably not there"

The stock job decides this per **stock line** (store + product) and writes it into `stock.json` as `rel: { ok, score, why }` on each in-stock line. This was built in #54, it's additive, and old apps ignore it. A line is **doubted** when `rel.ok === false`, and `rel.why` is the one reason line shown to people.

**The rules themselves, their thresholds and their exact reason lines live in
[stock-reliability.md](stock-reliability.md), which is the one place they are written down.** This
document used to carry its own table of them; it drifted out of step with the code within weeks,
because the thresholds moved once `history.json` was long enough to measure them against. There is
no table here any more on purpose. Today those rules are `stuck`, `one`, `flapping`, `vanishing` and
`lowForever`, and the first one that applies supplies `why`.

Two sources of doubt are this document's own, and are not part of `rel`:

- **reports** — 2 or more established accounts said it wasn't there in the last 48 hours, and no
  restock since. Reason line: `2 people found none here today` (`yesterday`, `in the last 2 days`).
  This needs the Supabase function specified below and is not built. When it is, it hides a line but
  never silences an alert on its own (see "How reports work").
- **store** — the store carries the `suspect` flag. This is not a reason line on a result; it already
  keeps a flagged store out of alerts on its own, in `findRestocks`.

Every reason fits one line at 390 px (46 characters or fewer). A line stops being doubted as soon as its count moves (a sale or a restock), or 48 hours after the last report.

## What the data actually showed (2026-12-23)

Four days of `history.json` — 734 store+product series across 213 Dollar General stores — say two
things, and both are bigger than any single store's habits:

**1. Three quarters of every sold-out we recorded never happened.** Of 699 zeros, **517 (74%)** were
a count dropping to 0 and coming back to *the same number* at the very next check (median gap 14.9
minutes — one check). They arrive in batches: at 12-20T11:00, **148 stores went to 0 in the same
minute** and 146 were back at 5 fifteen minutes later. That is a lookup coming back empty, not a
shelf emptying. Every one of those pairs polluted the history, and a return was treated as a
restock, which is what a push alert is built on.

**2. One product reads exactly the same at every store.** "Pokémon Trading Card Pack, 10 ct" is
reported as **5 at all 210 stores**. Nothing else comes close: the next product's most common count
covers 16% of its stores. A number identical at 210 stores is a catalogue default.

## The blink

A count that comes back to the same number within **45 minutes** after one empty answer is taken
back out, in `mergeChain` and in `updateHistory`: the stretch in stock stays unbroken, the log keeps
no sale and no restock, and `since` goes back to when the count really started. A gap longer than
that, or a different count on return, is a real move and still counts.

## The same count everywhere

`sameEverywhere` (`reliability.js`) groups an exact-count chain's in-stock lines by product. When one
count covers at least **80%** of at least **20** stores carrying it, that count is a default and
**none of it is real** — unlike a floor, which only takes off what a store never goes below. A store
reading something else keeps its own count.

It has flagged exactly one product every day since, and takes out as many lines as there are stores
carrying it: 210 of 685 on 2026-12-23, 211 of 705 on 2026-12-27. The reason reads `211 of 211 stores
near you show the same 5: that's a default, not a count`.

## The standing count (a phantom floor)

Doubting a line hides it. One pattern deserves more than that, because the count itself is wrong
rather than merely suspect: a store that **never goes below the same number**. A Dollar General
store will sit on, say, 8, climb when a delivery lands, and settle back on 8 once the real stock is
gone. Those 8 were never on the shelf.

`applyPhantomFloors` (`reliability.js`) looks at up to 45 days of a store+product series and needs
all of:

- the series never reaches 0 in that window (a store that really empties is one we can believe);
- the stretch is at least 10 days long;
- it climbed above the floor and settled back on the very same number at least twice.

Then the floor comes off the line before anything else reads `stock.json`:

- at or below the floor, the line becomes `in: false, qty: null` — it shows as none, not as stock;
- above it, only the surplus is real (`12` with a floor of `8` becomes `4`);
- the line keeps `phantom: { floor, why }` for the reason shown to people, and `said: { in, low, qty }`,
  the store's own reading, so the next run still diffs against what the store says and a zeroed line
  never looks like a fresh restock.

The history (`history.json`) always keeps the store's own counts, so the pattern stays visible and
the floor can be found again — and stop applying when the store starts telling the truth.

The reason line reads `This store never goes below 8 of this, so 8 copies are treated as not on the
shelf`, under `Counted, but not on the shelf` in place of a sold-out time, on the website and in the
app.

## Website (`Stock.tsx`)

### Hidden by default

- Doubted lines are left out of both views (By store and By product) and out of the counts in the header. Push alerts skip lines doubted by our own data (every rule except `reports`). Reports alone never stop an alert (see below).
- The store-level orange `Counts often wrong here` goes away. The per-line reasons replace it, so the page stops shouting.

### "Show N hidden"

- **One quiet line above the list, for the whole page** (this was built in #63, which is better than one per card when hundreds of lines are hidden):
  - `116 hidden: probably not on the shelf.` in `--t-sub` `--label-2`, with a small `.btn sm` beside it: `Show them` / `Hide them`. The number is whatever is hidden on the file being read; it was 116 of 435 on 2026-12-27.
  - It always starts hidden on each visit. The choice isn't remembered.
  - The count respects distance and the search box. The line isn't shown when nothing is hidden.
- A store whose every line is hidden drops out of the list until `Show them`.

### A hidden line, shown

- Same row layout, with `opacity: .6` on picture and name. The status pill becomes grey (`--fill-2`, `--label-2`) with the word `Doubtful`.
- Under the name, in place of the "since" line, one line in `--t-sub` `--label-2`: the reason alone, no prefix, for example `Same count (5) for 9 days, never sold down`.
- No icon and no colour. The words do the work.

### "Not there" report

On every **visible, in-stock** line, a quiet text button after the since-line: `Not there?` (`--t-caption`, `--label-2`, underline on hover, 44 px tap area made with padding).

- Tap: confirm inline (no modal). The row's right side becomes `Report it wasn't on the shelf?` with the buttons `Report` (accent text) and `Cancel`.
- After: `Thanks. Others will see this.` for 3 seconds, then the button reads `Reported` (disabled) for that line for 24 hours on this device.
- **Signed in only**, so it can't be spammed for free. Signed out, the button reads `Not there? Sign in to say so` and links to `/settings#account`.
- One report per person per store + product per 24 hours. Reporting a line you reported already does nothing.

## iPhone app (`StockView.swift`, `StockStoreView.swift`)

- The same hiding, with the same reason words.
- One row at the top of the list: `116 hidden: probably not on the shelf.` with a `Show them` / `Hide them` button (`.subheadline`, `.secondary`).
- Hidden rows when shown: `.opacity(0.6)` on picture and name, a grey `Doubtful` capsule, and the reason as `.footnote` `.secondary`.
- `Not there?`: a swipe action on in-stock rows (`.swipeActions { Button("Not there") }`, grey tint) plus the same item in the row's context menu. It confirms with `.confirmationDialog("Report it wasn't on the shelf?", …)` and the buttons `Report` / `Cancel`. Signed out: the action opens sign-in.

## How reports work (free, for Web and Security)

- Supabase free tier: a new table `stock_reports (user_id, store_id, product_id, created_at)`, RLS on, **no select policy** for anyone. A unique key on (user, store, product, day) stops repeats.
- **Insert only through `report_not_there(store_id, product_id)`.** It's a `security definer` function with `set search_path = public`, `execute` granted to `authenticated` only. It:
  - **Counts only established accounts:** at least 3 days old, with a confirmed email (`auth.users.created_at`, `email_confirmed_at`, read inside the function). Otherwise it returns ok but stores nothing, so the reporter gets no hint.
  - Checks `store_id` / `product_id` against the exact formats the stock job writes (e.g. `^(dg|bestbuy):[A-Za-z0-9-]{1,40}$`), not just their length.
  - Caps each user at **10 reports a day** and **3 per store a day**. The limit message only appears when a real limit is hit.
  - Deletes rows older than 7 days as it goes, to stay small.
- **Reading counts:** `stock_report_counts()` is `stable`, with `set search_path = public` and `execute` granted to `anon`. It returns only lines with **2+ reports in the last 48 hours** (`store_id, product_id, n, last_at`), capped at 5,000 rows, and never user ids. The stock job uses it for the `reports` rule.
- **Reports never silence alerts on their own.** A line doubted only for `reports` is hidden on the page, but its first-time restock alert still goes out. Alerts skip only lines doubted by our own data (every rule but `reports`). That way two throwaway accounts can't hide restocks from alert users.
- The job runs every 15 minutes already, so a report shows up for everyone within about 15 minutes. The reporter sees `Reported` at once.

## Empty, loading, error, offline

| State | What shows |
|---|---|
| Everything nearby is doubted | The usual empty state, but the body is `Nothing we'd trust within 15 miles.` with the `Show them` button under it. |
| Report fails (offline or error) | The row returns to normal, with `Couldn't send. Try again.` in `--down` for 3 seconds. |
| Report limit hit (10 a day, or 3 at one store) | `That's enough reports for today. Thanks.` |
| Old `stock.json` without `rel` | Everything shows as today, with no hidden lines. |

## Done when

- [x] `stock.json` lines carry `rel` per [stock-reliability.md](stock-reliability.md), with tests for each rule and the precedence order.
- [ ] Web and iOS hide doubted lines, show the one `N hidden` line with `Show them` / `Hide them`, and show the exact reason line on each.
- [ ] Signed-in users can report `Not there?` with the confirm. A second person's report hides the line on the next check.
- [ ] Lines doubted by our own data never trigger push alerts, and lines doubted only by reports still do.
- [ ] No user ids leave the database. The report table has no select policy.
- [ ] Screenshots at 390 px and desktop, light and dark, on a side branch.

## What `phantomFloor` has actually done so far — measured 27 December

The stock pass left one finding open on purpose: `phantomFloor`'s 45-day window could, from early
February, let a quiet store's phantom count publish as ordinary stock. It had three candidate fixes
and no data to choose between them. Here is the data, from the live `history.json` and `stock.json`
on the `stock` branch.

**It has never fired.** The published history starts 19 December and is 8.7 days old; the rule needs
`floorDays: 10` before it will judge anything, so **0 of 377** published in-stock entries can be
evaluated by it today. It begins around 29 December. Nothing is wrong with it — it has not had a
turn yet.

**Silence here is not an unscanned store.** `history.js` writes a point only when the count *changes*
(`if (last && last[1] === value) return`), so a series with one point is a store whose count has held
steady, not one nobody looked at. That matters, because the window argument assumed the second thing.

**245 of 734 series have never changed**, and 230 of those publish a non-zero count that neither rule
can judge: `phantomFloor` needs three points, and `sameEverywhere` flagged **0** products today.

**But they do not look like phantoms.** A catalogue default is one number at nearly every store. These
are spread right across the range — for `dg:820650806568`, 39 stores carry 21 distinct counts, the
commonest appearing 7 times:

```
14x7  15x4  3x3  1x3  46x2  27x2  13x2  2x2  4x2  8x1  31x1  9x1  6x1
11x1  35x1  117x1  7x1  62x1  30x1  19x1  18x1
```

That is the shape of real stock, varying store to store. `dg:820650801563` (50 stores) and
`dg:820650105838` (34) look the same.

**So: no change.** Lowering `floorReturns`, widening the window or treating a flat count as suspect
would each hide these 230 lines, and the evidence says they are ordinary stock. The failure that
costs the most here is hiding something that is really on the shelf — the same fault the iOS pass
found when a store's own page contradicted the list that sent you there. Tightening a rule that has
not yet judged a single line, against data showing no phantom signature, would be trading a real
risk for a theoretical one.

**What to watch instead.** The first `phantomFloor` judgements land around 29 December. The questions
then are whether the floors it picks are counts a store genuinely never goes below, and whether the
45-day window starts dropping points before a slow-changing series reaches three. Revisit in February,
with judgements to look at rather than a projection.
