# Chinese card prices (T11)

Checked on 2026-12-15. The question: is there a free source of **real** prices for Chinese Pokémon cards (Simplified or Traditional) that we could store?

## Answer: not today

| Source | Free? | Chinese cards? | What I found |
|---|---|---|---|
| TCGCSV (TCGplayer) | yes | **no** | TCGplayer has 95 categories. The only Pokémon ones are "Pokemon" (3) and "Pokemon Japan" (85). None of their 686 sets is a Chinese product. ("CS1" in Pokemon Japan is a Japanese collection sheet.) |
| PokemonPriceTracker (the one paid API we have) | already paid | **no** | Its API's `language` setting only takes `english` and `japanese`. Chinese and Korean aren't mentioned anywhere in its API reference. |
| PriceCharting | **no** (paid token) | some | Has some Chinese sets, but needs a paid subscription. Rule 4 says no new paid services. Our code also skips its Chinese sets on purpose (`pricecharting.js`). |
| eBay Browse (free tier) | yes | listings only | It shows only items **for sale now**, not sales. An asking price isn't a market price, so using it would break rule 5. The eBay keys also aren't set (`EBAY_CLIENT_ID` is empty in the runs). |

## What we do instead (already built)
A card marked **Chinese** has no market price. It shows a CHINESE banner, is valued at the owner's own "Your value" (or not at all), and doesn't count toward master sets. That stays honest: we never show a made-up number.

## When to look again
- If PokemonPriceTracker adds a Chinese `language` value, add Chinese like we did Japanese (`server/src/japan.js`): its own catalog file, never mixed into English prices.
- If TCGplayer adds a Chinese category, TCGCSV gets it automatically. Check `https://tcgcsv.com/tcgplayer/categories`.
