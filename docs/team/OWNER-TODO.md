# Things only you can do

Three kinds of thing are here: **one setup step**, **checks that need the phone in your hand**, and
**decisions that are yours**. Nothing else is waiting on you — the team applies database changes and ships updates by
itself.

Everything below came out of work that is already merged and live. None of it is a bug report; it is
the set of things that were reasoned about carefully but could not be *seen* from here.

## One setup step: turn on price alerts

Price alerts are built but **no alert is being sent**. The daily price run says
`alerts: not set up (no SUPABASE_SERVICE_KEY)`. Only you can add this key.

1. Open [Supabase](https://supabase.com/dashboard), pick the Comps project, then **Project Settings**
   and **API Keys**. Copy the **secret** key (older screens call it `service_role`).
2. Open the [new secret page](https://github.com/nicdeleon00/comps/settings/secrets/actions/new).
   Name it `SUPABASE_SERVICE_KEY`, paste the key, and save.

The key can read and change everything in the database. Don't paste it anywhere else, including a
chat.

## Start here — this one decides whether four changes did anything

**Tap 2 pt outside the scanner's close circle. Does the scanner close?**

That is the whole question behind `.padding` + `.contentShape`, and the same answer covers the
scanner close, torch and set-lock buttons, the QR sheet's close, the import chips, and the zoom bar.
If the tap does nothing, those are all no-ops and the technique needs replacing — so check this
before spending time on anything else. (For the zoom bar specifically: tap 4 pt outside an *unlit*
circle.)

## Collection

1. **The header height.** Screenshot at 402 pt: does the list show **three rows**? The header is
   324 pt, 142 pt shorter than it was — but 142 is 1.97 card rows, so "three" rests on rounding.
   **If it comes back at two, the next thing to shrink is the 42 pt hero value, not the chart.**
2. **The filter row behaves two ways.** Scroll the list — the filter/sort/layout row should pin to
   the top. Switch to grid using the toggle *inside that row*, scroll again — it scrolls away. The
   same row, two behaviours, switched by a control sitting in it. Nothing has shipped for this; it
   is a finding awaiting your eye.
3. **The hero value at its new width.** It lost `design: .rounded` and gained `.monospacedDigit()`.
   A six-figure total is the one to look at — monospaced digits are wider.

## Market

4. **The Deals/Stock switcher sits below Stock's search field** — you choose what you are searching
   after the box you would search in. Correct, possibly backwards to read.
5. **Stock's four-band stack**: inline title, search, Market's switcher, Stock's own row. Does the
   seam between the last two read as one band or two? There is ~16 pt of dead padding in it.
6. **The three-segment picker on Deals** (`Undervalued | Watching | Marketplace`) beside `Filters`
   at 390 pt. This is the least certain measurement in the set and the one that looks broken if it
   is wrong.
7. **`Filters` with nothing held back.** Turn Stock's `In stock only` off, change nothing else: the
   badge should show no number, and `Reset` inside the sheet should still work.
8. **Marketplace's `Filters` can never carry a number.** Check it does not read as broken beside
   Undervalued's, which can.
9. **A store page with a `Doubtful` pill above a history chart** still showing that store's own
   counts. The chart will legitimately disagree with the pill above it.

## Sets

10. **Tap a card in the printings sheet** — does the card page arrive, or is the push swallowed as
    the sheet dismisses? Back out: you should land on the set page with the sheet gone.
11. **Sets' sort button at its new shape** — a rounded rectangle beside capsule chips, where it was
    a circle.
12. **A price at 70% scale.** An owned four-figure card is `#123` + `Have` + `$1,234.56` in a
    ~115 pt cell, so the price shrinks to about **7.7 pt**. That is the right number small rather
    than a different number readable — but check it is still legible.

## Scanner

13. **"Keep scanning" beside a long card name** in the single-scan sheet's title. `Iono's Bellibolt
    ex` will truncate to an ellipsis rather than break, but it may read badly.

## One pass with large text (AX3, then AX5)

14. **The four sort buttons' pills grow around their glyphs** instead of being overrun. Three of
    four were broken here until recently — `.frame(width:height:)` sizes without clipping, so the
    arrow spilled past its pill. **This is a defect at large text, and the main thing the shared
    band button fixes.**
15. **The counts line** `28 cards · 18 unique · 2 graded` — three clauses and two separators should
    wrap tidily rather than needing a stack.
16. **Both filter sheets at the medium detent**, where three sections and two footers have to fit.
17. **Stock's `Store` picker with a dozen chains** — one row per chain, so the detent scrolls.
18. **The scanner's top bar**, where the set-name capsule already competes with two circles.

## One pass in dark mode

19. **Collector avatars.** The monogram colour is fixed and does not adapt, with a white monogram on
    it. Check contrast across the hue wheel.
20. **The grade pill in a trader's card tile** — wider than the bare red text it replaced, in a grid
    cell beside the price. Do they still fit on one line?
21. **The sales list's profit figures**, now in the same up/down tokens as the total directly above
    them.

## The camera, with cards in hand

22. **The 0.66 frame-aspect threshold.** The presets should give 0.75 (4:3 photo) and 0.5625 (16:9
    video), so 0.66 sits between them with room. Confirm the phone delivers those — and in
    particular that it never returns a rotated buffer where the ratio inverts to 1.33 or 1.78.
23. **Does the framing flip inside the 0.25 s scrim fade** when you tap between Single and Binder?
    The point of that change is that the crop, the page guide and the outlines turn on the same
    frame. If the preset change outlasts the scrim you will still see one jump, just later.
24. **Close the scanner while holding the phone in landscape.** Known trade-off: it may stay
    portrait until the phone moves. Self-corrects on any movement.
25. **Leave the scanner with Market underneath** — tabs, inline title and switcher band should all
    be where they were, nothing reflowing as the cover slides off.
26. **The zoom bar as you change levels** — the row should not shuffle sideways as the lit circle
    moves.

## Accessibility, any time

27. **`TiltingCard` with Reduce Motion on** — the card lies flat and stays flat under a drag, and
    VoiceOver reads the name *without* the "drag sideways to turn" sentence.
28. **Tap the very corner of a chip** and see it select.

## Decisions that are yours, not checks

- **Green on things that are not money** — Deals discount percentages, "complete" badges, the sale
  tick. `system.md` says green is money only. Flagged independently by two passes.
- **Deals' "Watching"** is now its own pane rather than a filter chip, because it swaps the data set
  rather than narrowing it. Contained revert if you would rather have the chip.
- **Five touch targets on the Collection screen** (sort, list/grid, binder chips, new-binder `+`,
  `Add what you paid →`) are held as one decision with item 1 above, because the binder bar would
  put 5–10 pt straight back onto that header.
- **Three targets that cannot be enlarged invisibly.** Sets' sort and chips at 44 costs 10 pt that
  **lands in slack — no row of cards lost**, and is the one worth taking. The copies stepper goes
  102 × 40 → 118 × 44, and a near-miss lands on the inert `×N`, so the failure is an unresponsive
  tap and never a wrong count. The *N*-pocket buttons cost 16 pt more of the viewfinder while you
  are framing a binder page.
- **Pinning.** Market pins its control bands; Collection and Sets do not, so `Filters` scrolls out
  of sight on a long set page. There is a real argument both ways: Market's bands are chrome over a
  list, while Collection's and Sets' belong with their headers.
