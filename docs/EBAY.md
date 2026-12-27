# Turning on live eBay listings

Everything is built. Listings start appearing under **Deals → Live listings** after the two keys are added.

## Steps (free)

1. Make a developer account at <https://developer.ebay.com> (this is separate from your normal eBay login).
2. Under **Application Keys**, create a **Production** keyset.
3. eBay keeps a new production keyset switched off until you deal with "Marketplace account deletion". On that screen, apply for the **exemption**: Comps stores no eBay user accounts, only public listing titles, prices and links for two days.
4. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, twice:
   - `EBAY_CLIENT_ID`: the App ID
   - `EBAY_CLIENT_SECRET`: the Cert ID
5. **Actions → Prices & website → Run workflow**.

Never paste the keys into a chat or a file.

## What might stop you

eBay says live use of its buying APIs is meant for partners and needs approval through the eBay Partner Network, which it may refuse ([Buy API requirements](https://developer.ebay.com/api-docs/buy/static/buy-requirements.html)). It isn't clear whether plain listing search needs that approval. Try the steps above first. If the run log shows `ebay` errors with 401 or 403, apply for the Application Growth Check in the developer portal.

## Sold prices

This gives **listings** (asking prices), not sold prices. eBay's sold-price API is closed to new applicants. Third-party "sold data" services get theirs by reading eBay's pages, which eBay's terms don't allow, so Comps doesn't use them. Card pages keep the link to eBay's own sold search.
