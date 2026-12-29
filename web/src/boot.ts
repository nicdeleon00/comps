// The new screens and the current pages have separate stylesheets, so only one set loads.
const path = location.pathname.slice(import.meta.env.BASE_URL.length).replace(/\/+$/, '')
const studio = /^(|discover|collection|sets(\/[^/]+)?|watchlist|trade|stock(\/store\/[^/]+)?)$/.test(path) && !new URLSearchParams(location.search).has('classic')
// Two separate statements: as one expression the build preloads one side's CSS for both.
async function start() {
  if (studio) {
    await import('./studio/main.tsx')
    return
  }
  await import('./main.tsx')
}
start()
