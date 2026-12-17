# Owner direction (newest first)

The owner's calls. They outrank the roadmap. UI/UX turns each into a spec (`docs/design/<topic>.md`) first; Web and iOS build from the spec, one small PR at a time. Same look and wording on both platforms.

## 2026-12-17

6. **One map of the app, same on web and iPhone.** The owner wants consistency in where to go and how to do and see things. UI/UX writes `docs/design/navigation.md` FIRST (before items 2-4), and everything else follows it:
   - Five places, same names and order on the website sidebar and the app tabs: **Collection** (binders, value chart, profit/loss, History, CSV, and a "Watching" filter instead of a separate Watchlist), **Sets** (one place for all sets; "Master set" is a mode on a set), **Market** (Deals, Stock, sealed products, price lookup as sub-tabs), **Collectors** (directory, profiles, trade lists, offers and messages; Trade folds in), and **Scan** (app tab; "Add" on the website).
   - Shared "how you do things" rules go into `docs/design/system.md`: every card opens the same card page; one chart style (charts.md) everywhere; the same range picker (1M 3M 6M 1Y All); the same add, select and move pattern; the same wording for conditions, Jumbo and "Near Mint only".
   - Build order: navigation.md, then the shared Chart on both platforms, then Master Set values, then Collectors+Trade, then Sets/Master Sets, then switch the navigation on both platforms in the same release. No data loss anywhere. Deals rework still waits for the owner.

## 2026-12-16

1. **One chart style everywhere.** Card price history, collection value, binder value, profit/loss and set progress all use the same chart: same axes, line weight, colours, range picker, tooltip/selection readout, empty and loading states, on web and iOS. Spec first, then replace the odd ones out.
2. **Values in Master Sets.** Show money in the master set area: total set value, value of what you own, what the missing cards would cost, and a price on each slot (owned or missing). Real prices only; say so where a price is Near Mint only.
3. **Collectors and Trade become one area.** Trade is redundant next to Collectors. Build trading into Collectors: browse collectors, open a profile, see their trade list, make an offer, and keep offers and messages in the same place. One entry in the navigation instead of two. Existing offers, messages and trade lists must keep working (no data loss).
4. **Sets vs Master Sets is confusing.** Make the difference obvious or merge them: one place to browse sets, with "Master set" as a clear mode of tracking a set (and clear names and short explanations). Spec the simplest version.
5. **Deals needs a rework, later.** The owner doesn't like how it looks ("vibe coded"). Don't redesign it yet. When it's time: UI/UX writes a concept and shows it before anything is built. Quality bar in RULES.md applies, and it should feel like a hand-made product, not a template.

Suggested order: 1 → 2 → 3 → 4. Item 5 waits for the owner.
