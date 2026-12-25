# What to build next

Written 25 December 2026, after a sweep of the live site, the published data and the price
database. Ordered by what would actually change how the app feels to use, not by effort.

The thing worth saying first: this is an app for two people who collect together. Almost every
card app is built for one person and a market. The things below that no other app does are the
ones where two collections are treated as two collections — not one shared pile, and not two
strangers trading.

## 1. Say it while scanning, not only on a card page

Today a card page says who else already owns that card. That is the right answer in the wrong
place: by the time you have opened a card page you have already decided to look it up.

The moment that matters is the shop. You are scanning a stack, and the row for a card you already
have between you should say so on the spot — "you have 2 · Kayla has 1" — before you decide to buy
it. Everything needed for this shipped with `who_owns()`; what is left is asking for it during a
scan without slowing the scan down, which means one lookup for the whole batch rather than one per
card.

## 2. A view of both collections at once

What are we worth, together. What have we got between us. Which of us is holding the thing.

Everything to build it exists: shared collections are readable, `who_owns()` answers per card, and
master-set progress is already computed per person. The missing piece is a page that treats the
pair as the unit — "we are four cards from finishing Base Set: you need two, she needs two" — and
is honest about which copy belongs to whom, because a collection is not a shared bank account.

## 3. Hand a card over without negotiating for it

The offer flow was built for strangers: propose, counter, accept, decline, message. That is right
for a stranger on the internet and wrong for the person you live with, who just wants the card
moved from one collection to the other.

A "give this to Kayla" that moves a holding, keeps what it cost, and leaves a line in both
histories would replace a five-step negotiation with one tap.

## 4. A wishlist each of you can see

The watchlist is private, which is right for price alerts and wrong for birthdays. A list the
other person can read — and a quiet way to mark something as handled without saying why — is the
difference between a wishlist and a shopping list.

## 5. Turn on the half of Deals that is asleep

Live listings is written, tested and dormant: it wants eBay API credentials, which are free with a
developer account and a one-off job. Until they exist, that whole signal is dead code and the
Deals page is working from asking prices alone.

This is the only thing on this list that needs something from you rather than from me.

## Known, and deliberately not fixed

- **Two prices are wrong and we cannot tell which way.** Shadowless 1st Edition Charizard reads
  $500 after months at $100,000; a Heal Energy reads $148.77 after months at $12.03. Both are now
  kept out of Deals, because a 200x move is the source changing its mind rather than a market. The
  prices on their own pages are still whatever the source says: the rule is real prices only, and
  inventing a better number would break it. If the source does not correct them, the honest fix is
  a quiet "this price moved further than we believe" on the card itself.
- **Dips are empty until about 30 December.** The rule needs ten days of history from the source we
  moved to on the 18th. It fills itself; nine real dips are already waiting.
- **Shared collection links still preview as the site.** Pre-rendering them means publishing share
  codes, which is a privacy decision, not a preview one.
- **The sealed product page** is an unfinished pull request from an earlier agent run.
