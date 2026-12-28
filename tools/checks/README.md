# Checks

Scripts that look at the site the way a person does — a real browser, a real page, measured. They
are not tests; `npm test` covers logic. These cover the things logic cannot see.

They exist because every defect worth fixing in late December was invisible in the source:

- A retired price provider still rendering a **$15,000 PSA 10** beside a $91.74 market price, nine
  days after the provider was removed. The code no longer referenced it; stale rows in a shipped
  database did.
- The Sets list cutting prices mid-number — **$841.75 rendering as "$8"** — on 18 of 215 rows. Every
  value correct, the box too narrow.
- **768 contrast failures.** The first pass found 2.

Run them with `node tools/checks/<name>.cjs`. They need Playwright and a page to point at — a local
preview or the live site.

## The scripts

| | |
|---|---|
| `contrast.cjs` | WCAG contrast over pages × widths × themes. Composites every translucent layer onto the first opaque one, and resolves colour through a 1×1 canvas so it handles every syntax the browser can parse, `color-mix` included. |
| `selftest.cjs` | A synthetic page with one case per failure class. **Run this before trusting a zero from `contrast.cjs`.** |
| `prices.cjs` | For every element rendering a price, walks its clipping ancestors and asks whether the box is fully inside each. Catches a price cut by an ancestor, which `scrollWidth`/`clientWidth` cannot see. |
| `svgtext.cjs` | Chart axis labels paint with `fill`, not `color`, so anything reading `getComputedStyle().color` is blind to them — and they are prices and dates. Until this folds into `prices.cjs`, run it too. |
| `diffgroups.cjs` | Takes two stylesheet directories and reports which identical-declaration groups collapsed or appeared. **Run across any PR that moves a colour token**, to see what quietly became a duplicate. |
| `cuts.cjs` | Truncation classes and console errors across routes. Partly superseded by `prices.cjs`; still the quickest sweep for page errors and sideways overflow. |

## Two rules these encode

**Self-test the instrument before trusting a zero.** Three separate checks reported clean while
broken. One walked only an element's own background and called a stock pill 1.00:1 — 62 false
alarms, loud and obvious. One dropped `color-mix` with a regex and *over-reported* contrast, so a
chip reading 4.16:1 came back as 5.01 — quiet, and far more dangerous. A quiet wrong check is how a
zero becomes a lie. Build a case you know is broken and confirm the check catches it.

**Scope is a silent filter.** The contrast pass that found 2 failures instead of 768 iterated
`.page *`. `.sidebar` and `.tabbar` are *siblings* of `.page`, so one selector hid the desktop
sidebar and the phone's entire primary navigation. Every inactive tab label was failing, on every
page, at the exact width being tested. When a check reports clean, ask what it could not reach.

**And a corollary for `diffgroups.cjs`:** a selector's shape cannot tell a name-for-a-thing from a
name-for-an-appearance. Filtering the stylesheet for bare single-class selectors keeps `.sidebar`
and `.holding-row` alongside `.muted`. Diffing what a change *collapsed* answers the question;
pattern-matching names only approximates it.
