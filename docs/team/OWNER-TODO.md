# Things only you can do

The team keeps this short. Each item says exactly what to do. Done items are removed.

1. **(Optional) More price data for $9.99/month:** upgrade PokemonPriceTracker to the API plan. Then in GitHub open the repo, go to Settings → Secrets and variables → Actions → Variables, and add `PPT_DAILY_CREDITS` = `20000`. Without this, the team keeps using the free 100 credits a day.
2. **Update the database (2 minutes):** open Supabase → SQL Editor, paste the whole file `supabase/schema.sql` from the repo and press Run. It adds limits that stop strangers from filling up the free database. (If you already did this, do it once more after the newest security changes are merged: it's safe to run again.)
