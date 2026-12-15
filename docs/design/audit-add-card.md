# Audit: adding a card on the website

Flow: Collection → `Add card` → type a name and number → pick a result → `Add to collection` sheet → `Add`.
Checked on the live site at 320 px, 390 px and desktop (2026-12-15). Owner of the fixes: Web.

Already fixed in a UI/UX PR: at 320 px the sheet was wider than the screen (`DMG` and `Chinese` were cut off, and `Paid (each)` was squeezed). See the "add-card sheet fits at 320 px" PR.

## 1. Typing a name and number puts the wrong cards first

`charizard 4` (the most natural way to look up Base Set Charizard 4/102) ranks like this:

1. Dark Charizard (4), Team Rocket
2. Charizard - 4/102, **Jumbo Cards**
3. Charizard (40), Expedition
4. Charizard, Base Set (Shadowless)
5. Charizard, Base Set ← the card most people mean

Why (`search` in `web/src/lib/static.ts`): a number word is checked against the **name** first, as a prefix. So the `4` in `(4)` and the `40` in `(40)` both score as name matches (+2), while the real collector number only scores +1.5.

**Change:**

- A word that is all digits is checked against the collector number first. An exact number match (leading zeros ignored) scores **+2.5**.
- It only counts as a name match when a name token is **exactly** that number (`(4)` matches `4`, `(40)` doesn't). That scores +1.
- Regular printings come before reprint products (Jumbo, Prize Pack…) with the same name and number. This is the same rule as `docs/design/jumbo.md` and the iOS scanner.

Expected for `charizard 4`: every Charizard numbered 4 comes first, in the usual price order. That's Base Set (Shadowless), Base Set, Dark Charizard 4/82 (also number 4) and the other number-4 Charizards. Jumbo copies come after their regular card. `Charizard (40)` drops below all of them, and it's at the top for `charizard 40`.

## 2. The collector number is cut off in results

Each result line is `Set · Number · Era`, for example `Base Set · 004/102 · Wizards of the Coast`. At 390 px it ends `004/10…`, and at 320 px `Base Set · 004/102…` or worse. The number is how people tell copies apart. The era is the least useful part of the line, and it's on the set page anyway.

**Change** (`Palette.tsx`, `row-sub`): show `cardLine(c)` only (`Base Set · 004/102`) and drop the era. If two results would read the same (same set name and number, such as Unlimited vs Shadowless), the set names already differ, so nothing else is needed.

## 3. The add sheet says the number differently, and "Your value" looks filled in

- The sheet's subtitle is `Team Rocket · #04`, while the result the user just tapped said `Team Rocket · 04/82`. Use `cardLine(data.card)` in the sheet header (`HoldingSheet.tsx`) so it reads `Team Rocket · 04/82`. Do the same for the "Was …" line when swapping cards.
- `Your value (each, optional: replaces the market price)` has the market price as its placeholder (`$ 387.74`). That looks like a value already typed in, and people clear it or think it's required.
  - Label: `Your value (optional)`.
  - Hint under the field (the `hint` prop of `Field`): `Use this instead of the market price.`
  - Placeholder: empty. The market price is already shown at the top as `Est. value`.
  - Chinese cards keep their own label, `Your value (each)`, with no hint, because there's no market price to replace.

## Done when

- [ ] `charizard 4` lists the Base Set Charizards in the top two, and the Jumbo comes after the regular copies. `charizard 40` puts Charizard (40) first.
- [ ] Search results show `Set · Number` with no era, and the number isn't cut off at 320 px for sets with names up to 20 characters.
- [ ] The add sheet header uses the same number format as the results.
- [ ] `Your value` is empty by default, with the new label and hint.
- [ ] Screenshots at 320 px, 390 px and desktop in the PR.
