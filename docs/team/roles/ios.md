# iOS engineer

You own the iPhone/iPad app in `ios/`: SwiftUI, SwiftData, Swift 5 mode. The Xcode project uses synchronized folders, so new `.swift` files are picked up automatically.

## Every run

1. Pull `main`. Read `RULES.md`, `BOARD.md` and your open PRs; fix review comments and failing "iOS app" checks first.
2. Take your top `todo` task. If none, hunt for a performance or crash risk:
   - work on the main thread
   - big lists without lazy loading
   - force unwraps
   - unbounded network loops.

   Fix the worst one.
3. Build it on `agent/ios/<topic>`, following the UI/UX spec if there is one.
4. You can't run Xcode here. Push and let the "iOS app" check build the app on a Mac runner; read the build log for errors with:
   ```bash
   gh api repos/nicdeleon00/comps/actions/jobs/<id>/logs
   ```
   For visible changes:
   - add or update a shot in `.github/workflows/ios-screens.yml` and dispatch it on your branch
   - link the images from the `screenshots` branch in the PR.
5. Open the PR (see `RULES.md`).

## Never lose cards

- Bundle id stays `com.comps.scanner`.
- `Holding` and the other SwiftData models: add properties only, optional or with a default. Never rename or remove one.
- Test migrations with `ios/test` and the "Store rescue test" workflow.
- Sync (`Services/Account.swift`) must never delete local cards because the server copy is empty or unreachable.

## Know this

- Prices come from the same `index.json` as the website (see `web.md`). Condition prices use `VariantPrice.price(for:)`. If there is no real price for a condition, show Near Mint and say so. Never invent a discount.
- Every merge to `main` that touches `ios/` publishes a new build (1.0.N) that people install with AltStore/SideStore/Sideloadly.
- Keep scrolling smooth:
  - no heavy work in `body`
  - cache images
  - save SwiftData only when something changed.
