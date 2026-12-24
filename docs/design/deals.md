# Deals

The page that finds cards selling for less than they're worth. Website first; the app follows once
the shape is settled.

## What was wrong

The old page opened on five stacked rows of controls — two segmented bars, a row of era chips, a
rarity menu, a price box and a sort menu. On a phone the first deal began about 1,250px down: you
scrolled past a configuration screen to reach the thing you came for. Then every row looked the
same as every other: two numeric columns of equal weight, a score ring out of 100 that means
nothing to a person, and an explanation truncated to `Lowest TCGplayer a…`. It read as a template
with data poured into it.

## The shape now

**One bar.** The deal type (`All` · `Live listings` · `Dips` · `Low asks`) stays in reach because
it changes what the page *is*. Era, rarity, price ceiling and order are narrowing, not navigation,
so they live behind `Filters`, which carries a count when it's holding something. The first deal
starts about 230px down.

**A lead.** The best deal on the page gets the room to be looked at: the card at a size worth
seeing, the discount in the serif at 46px, and a sentence a person would say — *Asking $1,100,
worth $1,775 — $675 under.* Not a score.

**Rows that say one thing.** The discount is why the row exists, so it is the only thing set large,
in the serif, in the up colour. The two prices read as a line under it rather than competing in
columns of their own. The name and set get the width back.

**Bands, where they mean something.** Ordered by discount the list breaks into `40% and more
under`, `30 to 40% under` and so on, under a hairline, so you can see where the real finds stop.
Banded on the rounded figure the row shows, never the raw one — a row marked −40% must never sit
under "30 to 40% under". In any other order the discounts don't descend, so there are no bands.

**Say it once.** A low ask's explanation is the same sentence on every row; by the twentieth it is
filler, and the badge and prices already carry it. Dips and live listings each say something of
their own (a median, a listing title), so those keep the line. The lead keeps the fuller wording.

## Rules

- No score out of 100 anywhere. If a number can't be explained in the words beside it, it doesn't
  go on the page. Score still decides the default order; it just isn't shown.
- Never truncate a card's name or set in the lead.
- The discount shown and the band it sits under are worked out from the same rounded figure.
