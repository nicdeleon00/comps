# Owner direction (newest first)

The owner's calls. They outrank the roadmap. UI/UX turns each into a spec (`docs/design/<topic>.md`) first; Web and iOS build from the spec, one small PR at a time. Same look and wording on both platforms.

## 2026-12-16

1. **One chart style everywhere.** Card price history, collection value, binder value, profit/loss and set progress all use the same chart: same axes, line weight, colours, range picker, tooltip/selection readout, empty and loading states, on web and iOS. Spec first, then replace the odd ones out.
2. **Values in Master Sets.** Show money in the master set area: total set value, value of what you own, what the missing cards would cost, and a price on each slot (owned or missing). Real prices only; say so where a price is Near Mint only.
3. **Collectors and Trade become one area.** Trade is redundant next to Collectors. Build trading into Collectors: browse collectors, open a profile, see their trade list, make an offer, and keep offers and messages in the same place. One entry in the navigation instead of two. Existing offers, messages and trade lists must keep working (no data loss).
4. **Sets vs Master Sets is confusing.** Make the difference obvious or merge them: one place to browse sets, with "Master set" as a clear mode of tracking a set (and clear names and short explanations). Spec the simplest version.
5. **Deals needs a rework, later.** The owner doesn't like how it looks ("vibe coded"). Don't redesign it yet. When it's time: UI/UX writes a concept and shows it before anything is built. Quality bar in RULES.md applies, and it should feel like a hand-made product, not a template.

Suggested order: 1 → 2 → 3 → 4. Item 5 waits for the owner.
