# Stock: how much to trust each "in stock" result

Owner: Web (the stock job). This is the rule book behind the hiding that
[stock-doubt.md](stock-doubt.md) specifies. That document owns the screens, the words on them, the
"Not there?" reports and the `sameEverywhere` and `phantomFloor` mechanisms; this one owns the rules,
where their numbers come from, and what the job publishes. The rules and their thresholds are written
down here and nowhere else — stock-doubt.md used to carry a table of them too, and it went stale
within weeks.

## The problem

A store's system says a thing is on the shelf. Often it isn't. The Stock page used to list every
result a chain returned and mark whole stores orange, so people drove to an empty shelf and learned
to distrust the whole page. We would rather say less and be right.

## What the job publishes

The stock job scores every **in-stock** result (one store + one product) and writes onto it:

```json
"rel": { "ok": false, "score": 0.55, "why": "Shows 1 on hand for 8 days" }
```

- `ok` — the flag. `false` means we think this is probably not on the shelf.
- `score` — 0 to 1, where 1 is "nothing odd". One rule takes off 0.45, two take off 0.9. It exists so
  a future screen can sort or shade by it; nothing reads it yet, and nothing should treat the
  difference between 0.55 and 0.1 as precise.
- `why` — one line of plain English, for a person, naming the pattern and the evidence. Null when
  `ok`. The first rule that fires in the table order below wins, so a result shows one reason, not a
  list. Every reason fits one line at 390 px, 46 characters or fewer. The longest a live file has
  produced is 44 (`Same count (14) for 10 days, never sold down`); the widest pattern reaches 46 only
  at a three-digit count and a three-digit day count, so the budget holds without being watched.

Results that are not in stock carry no `rel` at all. An older `stock.json` without `rel` shows as it
always did, with nothing hidden.

Two consequences, both already built:

- **Hidden by default.** `rel.ok === false` results are left out of both Stock views and out of the
  header counts, behind one quiet line — `111 hidden: probably not on the shelf.` with a `Show them`
  button — that starts closed on every visit and is not remembered. Shown, the row dims, its pill
  reads `Doubtful`, and `why` replaces the "since" line. Same on iPhone.
- **No alerts.** `findRestocks` skips any result whose `rel.ok` is false, so a push alert never goes
  out for stock we doubt.

## The rules

Measured against the live `history.json` and `stock.json` on the `stock` branch: 734 store+product
series across 211 Dollar General stores, 2026-12-19 to 2026-12-27, checked every 15 minutes. The
history holds **one point per change**, so a series with a single point means every check read the
same number.

After `sameEverywhere` has taken the catalogue default off (below), **434 results read as in stock**.
These rules flag **111 of them (25.6%)** and leave 323 standing.

| Rule | When | Flags | Reason line |
|---|---|---|---|
| `stuck` | A count we have **seen change at least once**, unchanged for 5+ days, never down inside the current stretch | 50 (11.5%) | `Same count (4) for 6 days, never sold down` |
| `one` | A count of 1, unchanged for 5+ days | 40 (9.2%) | `Shows 1 on hand for 8 days` |
| `flapping` | Back in stock 3+ times in 3 days | 0 (0.0%) | `In and out of stock 5 times in 3 days` |
| `vanishing` | At this store, 80%+ of at least 3 arrivals read 0 again within a day | 31 (7.1%) | `Items here vanish within a day (4 of 5)` |
| `lowForever` | A chain that reports "low stock" **without** a count has said it for 7+ days | 0 (0.0%) | `"Low stock" for 9 days` |

Ten results hit two rules; the rest hit one.

### Where the thresholds come from

The history can measure how long a count normally holds before it moves, because it records every
change. Taking every hold it has watched from one end to the other:

| Count | Holds measured | Median | 95th percentile | Longest |
|---|---|---|---|---|
| 1 | 52 | 0.84 d | 3.60 d | 4.94 d |
| 2 | 47 | 0.61 d | 3.52 d | 5.30 d |
| 3–4 | 89 | 0.68 d | 3.60 d | 7.79 d |
| 5–9 | 688 | 0.87 d | 3.08 d | 7.06 d |
| 10–19 | 259 | 0.72 d | 3.35 d | 6.79 d |
| 20+ | 398 | 0.52 d | 3.16 d | 7.09 d |

A count that moves at all moves within about a day, at every size, and 95% of holds are over inside
3.6 days. **Five days** is past that everywhere, which is where `stuckDays` and `oneDays` come from.
And when a count does move it almost always moves *down*: of 1,533 readings we watched to a
conclusion, 97% to 100% dropped at the next point, depending on size.

### Why `stuck` only judges a count it has watched move

This is the one condition that is not about duration, and it is the most important line in the file.

251 of the 434 in-stock results have shown **one reading for the whole eight days**. Applied to those,
"the same count for days on end" flagged **252 results — 58% of the shelf**. That number is mostly a
fact about us: our history is eight days old, so every result that has not moved looks eight days
stuck, including every slow product that nobody near this ZIP buys. Hiding more than half the page
tells a person nothing, and we cannot defend each of those 252 lines one at a time.

So `stuck` waits until the history has seen that store+product's count change at least once. After
that, the feed has proved it updates this row, and a five-day hold is the row's own habit rather than
the edge of our window. That is 50 results instead of 252.

The 251 single-reading results are **not hidden**. We do not know yet, and saying so by showing them
is more honest than guessing. As the history grows, rows that really are frozen will either be caught
by `phantomFloor` (which needs a longer window still) or will show a change and come under `stuck`.

`one` is deliberately the exception: it judges a single reading too. A 1 is not a number a shelf
rests at — of 52 readings of 1 we watched to a conclusion, 51 dropped and none held past 4.9 days —
and the claim stays narrow at 40 of 434, so it keeps its meaning.

### `flapping` flags nothing on the page and does all the work on alerts

The zero in the table above is real but it is the most misleading number in this document, so read
this before concluding the rule is dead.

`flapping` flags none of the results **currently in stock**, because by the time a row has settled its
last few arrivals have fallen outside the three-day window. But it fires **at the moment of an
arrival**, which is the moment an alert is decided: replayed over the 673 arrivals the history has
watched happen, it would have flagged **221 of them**. See "Does any of this actually stop an alert?"
below.

It is also the only rule here that can ever hold an alert back on a result's own history. `stuck` and
`one` both need days without a change, and an arrival sets `since` to now — so on a fresh arrival
their span is zero days and neither can fire, on any data, ever. Measured: `stuck` and `one` fire on
**0 of 673** arrivals. That leaves `flapping` and the store-level `vanishing`.

What `flapping` no longer catches is the empty lookup. Of the 699 zeros in the first four days, 517
were a count dropping to 0 and coming back to the same number at the very next check (stock-doubt.md,
"What the data actually showed"); the blink fix (`history.js`, and stock-doubt.md's "The blink")
removes those before they reach the history. What is left is the real thing: a row that sells out and
comes back, at a different count or after a longer gap, three times in three days.

### Why `lowForever` flags nothing, and stays

It judges only a chain that reports "low stock" *instead of* a count, which is what Best
Buy's API gives. There is no Best Buy in the current file. Dollar General has 92 results marked low,
but we set that flag ourselves from its count (`qty <= 2`, `dollargeneral.js`), so judging it here
would restate `stuck` and `one` in different words and take 0.45 off twice for the same evidence. The
rule is gated on the chain, not on a chain's name: any chain configured with `exact: false` is judged,
any chain that reports counts is left to the count rules.

### Why `vanishing` now means a day, not a check

It used to mean "gone again by the next check" — fifteen minutes, with slack to two hours. On the
live history that is **0 stores**, again because the blink fix takes those pairs out. The pattern that
survives is slower: of 840 arrivals watched to a conclusion, 679 later read 0, and the median of those
took **31 hours** to do it. At a day, 17 of 211 stores cross the bar (80% of at least 3 arrivals), covering 31
in-stock results. At 36 hours it is 30 stores and 52 results, which starts to catch stores that are
merely busy; a day is the honest edge.

This is the one rule that judges a **store** rather than a result, so every in-stock result at such a
store is hidden with the same reason.

## Does any of this actually stop an alert?

Hiding a result on the page and holding an alert back are different questions, and the flag counts
above answer only the first. Live runs are no help on the second: two runs were watched in a row and
nothing came into stock in either, so the zero alerts said nothing. The history does hold arrivals
that already happened, though, so every one was replayed — the whole `stock.json` rebuilt from the
history as it stood at that minute, the floors and the rules run on it, and `findRestocks` asked what
it would have sent. The store-level `suspect` flag was rebuilt as of each arrival too, rather than
borrowed from today's file.

**673 arrivals. 17 alerts.** Where the rest stop:

| Stopped by | Arrivals |
|---|---|
| Store further than 15 miles (`STOCK_ALERT_MILES`) | 531 |
| Store already flagged as wrong-counting (`learnWrongCounts`) | 28 |
| Count taken off by `sameEverywhere` or a floor | 93 |
| **Held back by the rules here** | **4** |
| Would alert | 17 |

All four were `flapping`. The old thresholds held back the same four and alerted on the same 17, so
#208 changed what the page shows and changed nothing about alerts. Lifting the `suspect` filter, so
only these rules decide, 31 arrivals reach them and the same 4 are held back.

**Was any of the four a real restock?** No. What the shelf did next, from the history:

| Store | Count | Afterwards |
|---|---|---|
| dg:3304 | 2 | the whole count went to 0 after 42.5 h |
| dg:3178 | 8 | the whole count went to 0 after 6.5 h |
| dg:3178 | 8 | the whole count went to 0 after 0.3 h |
| dg:3178 | 8 | still in stock, has not moved since |

None of them ever sold down a copy at a time, which is what real stock leaving a shelf looks like.
dg:3178 reported the same 8 three times in two days and lost all of it each time, once inside twenty
minutes. Holding those back is the rule doing its job.

`vanishing` has held back nothing so far, but it can: 2 of its 17 stores are inside the alert radius
and not already flagged, so an arrival at one of those would be held. Worth re-running this replay if
anyone reports a restock they expected and did not get.

## What this does not do

`sameEverywhere` and `phantomFloor` are a different mechanism and are specified in stock-doubt.md:
they change the count itself before anything reads `stock.json`, rather than flagging it. On the live
file `sameEverywhere` zeroes 211 results — one product reading exactly 5 at all 211 stores, a
catalogue default — and those never reach these rules. Nothing here duplicates either.

`phantomFloor` has never fired, because it needs a 10-day stretch and the history only passed 8.3 days
on 27 December. Rather than wait, it was run against the real series with the clock moved forward,
which is what a row that does not change between now and then will look like on the day the window
first qualifies. One day forward finds nothing; **two days forward — around 29 December — it finds
exactly one series in 734**:

```
dg:30244 | Pokémon Trading Card Pack, 10 ct     counts 5, 17, 5, 17, 5     floor 5
```

That is the one store of 211 that ever leaves the catalogue default on that product, climbing to 17
twice and settling back on 5 both times. It is a true find — but `sameEverywhere` already takes the
whole 5 off while the store reads 5, and that branch wins, so **the floor changes nothing today**. It
earns its keep only when that store reads 17 again: then the default does not apply, the floor does,
and the result shows 12 rather than 17. Both cases have tests.

The ceiling is worth knowing, and it has been the same every time it has been counted: of 734 series,
the ones that have never read 0 (305 on 27 December, 327 that morning) narrow to about 50 with three
or more points, and to **exactly one** that returns to the same floor twice. The first two numbers
shrink as more rows record their first 0; the last has not moved. So this rule will stay rare here
whatever the window length — which is the right shape for a mechanism that rewrites a count rather
than flagging it.

Checking it early paid for itself: its reason line had read `5 copys of the count are treated as not
on the shelf` since the day it was written, because nothing had ever made it print.

The `reports` and `store` sources of doubt are not part of `rel` today, and stock-doubt.md keeps
them: `reports` needs the Supabase function that document specifies, and the store-level `suspect`
flag already keeps a flagged store out of alerts on its own, in `findRestocks`.

## Keeping it honest

- Every number above was measured, not chosen. When the history gets materially longer, measure
  again: the holds table and the 58% figure are both window-dependent, and `stuckDays` should be
  re-checked against a fresh 95th percentile.
- The flag counts are a snapshot and drift upwards between runs on their own, because four of the
  five rules are about duration: results cross the five-day bar as the clock moves. The first live
  run on these rules, half an hour after the file they were measured on, read 116 of 435 rather than
  111 of 434 — all five of the difference in `stuck`, none of it in the other rules. Expect that
  drift; it is not a reason to move a threshold.
- A rule that flags more than about a quarter of in-stock results is suspect. One that flags half is
  wrong, whatever its reasoning: at that point it is describing the shelf, or us, and not an error.
- A reason a person cannot check against the row in front of them is not a reason. Every line names
  the count, the span or the tally it is built from.
- Count how many results a rule flags *and* how many alerts it holds back. They are not the same
  question and `flapping` answers them oppositely: nothing on the page, everything on alerts. A rule
  that reads zero on today's `stock.json` can still be the one deciding whether a phone buzzes.
- A rule nothing has ever made fire has never had its output read by anyone. `phantomFloor` carried
  "5 copys" for weeks. Before a rule's first real firing, make it fire on purpose and look at what it
  prints.

### One gap, found by running the clock forward and left for the owner to decide

`phantomFloor` looks only at the last `floorWindowDays` (45) and needs the points inside that window
to span `floorDays` (10). A store that settles on a floor and then goes **completely silent for 45
days** has all its points fall outside the window, drops below three points, and stops having its
floor taken off — though it has not started telling the truth, it has stopped saying anything.

The reason this is worth writing down rather than shrugging at is that **nothing catches it on the way
down.** Driven past the threshold on made-up-but-real-shaped points, the row publishes as `in: true,
qty: 8` with `rel: { ok: true, score: 1, why: null }` — a phantom count shown as ordinary stock, with
no reason line and nothing hiding it. `stuck` does not cover it, and cannot: the floor pattern's
settle-back (14 → 8) is a fall inside the current stretch, so `stuck` reads it as stock that sold down
and declines to judge it, for as long as the row stays in stock. That is exactly why the floor is a
separate mechanism, and exactly why its expiry leaves a hole.

No alert goes out, at least: `since` does not reset when the floor stops applying, so `findRestocks`
never sees the row as new.

It cannot bite today. Only one series has a floor at all, and `sameEverywhere` covers that one. It
needs a store whose floor is *not* also a fleet-wide default, which then goes silent for 45 days —
mid-February at the earliest. Three ways to close it suggest themselves (keep a floor applying while
the series stays silent; let `stuck` ignore a fall that returns to the same number; widen the window),
and there is no data here to choose between them, so none has been taken. Whoever has a longer history
should pick one.

## Done when

- [x] Each rule has tests with a sample history, for the case that fires and the near miss that does
      not.
- [x] `npm test` passes from the repository root.
- [x] Flagged results carry `ok`, `score` and `why`, and never reach a push alert.
- [x] The flag counts each rule produces on the live file are written down here and in the pull
      request that set them.
- [x] Every arrival the history recorded has been replayed through `findRestocks`, and each one the
      rules hold back has been checked against what the shelf did next.
