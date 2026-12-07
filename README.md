# Sister & Sewn Studio

A sourcing companion for interior designers. See `CLAUDE.md` for the product rules.

## What works in this first version

- Email sign-in (magic link). The first person to sign in becomes admin.
- Today: things that need you (order-by dates from lead times, holds ending, Desk replies), new Exchange pieces, the Founding Collection.
- Ask the Desk: describe a need or add a photo; the AI searches only the catalog and the Exchange and explains each pick from that record's facts. Hand any search to the Desk.
- Projects: save items, install dates, notes (with voice dictation where the browser supports it), client view with no pricing, copy spec as CSV.
- Exchange: search, yardage filter, holds with the rules in `CLAUDE.md`.
- Makers: each maker's place, people and story from their Shopify collection, with their designs.
- Desk (staff): every request, AI draft, edit, approve and send.
- Admin (staff): import the CSVs in `seed/`, see data gaps.

## Set up (about 30 minutes)

1. **Supabase:** create a project at supabase.com. In SQL Editor, run `supabase/migrations/0001_init.sql`, then `0002_makers_stories.sql` (makers and stories pulled from the Shopify store), then `0003_request_details.sql`, `0004_grants.sql` , `0005_hold_three_days.sql`, `0006_width_text.sql` and `0007_colourways.sql`. Or run `supabase/setup.sql` once, which holds all of them.
2. **Auth:** Authentication > URL Configuration: set Site URL to your app's address (for local work, `http://localhost:5173`).
3. **AI Desk:** install the Supabase CLI, then:
   ```
   supabase link --project-ref YOUR-PROJECT-REF
   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   supabase functions deploy desk-search
   ```
4. **Local run:** copy `.env.example` to `.env.local`, fill in the Supabase URL and anon key (Project Settings > API), then `npm install` and `npm run dev`.
5. **Sign in** with your email. You are the admin. Go to Admin and import `seed/sister_and_sewn_products.csv` and `seed/trade_exchange_lots.csv`.
6. **Deploy:** import the GitHub repo into Vercel, add the two `VITE_` variables, deploy. Add the Vercel address to Supabase's allowed redirect URLs.

## Next

Shopify sign-in and trade pricing, product photos and nightly sync from Shopify, Haines Collection and eBay partner feeds, calculators, scanner, calendar feed. See the strategy doc.


## Shopify sync

`supabase/functions/shopify-sync` keeps the catalog and the Trade Exchange in step with the store. It only reads.

1. In Shopify admin: Settings > Apps > Develop apps > Build apps in Dev Dashboard. Create an app called "Sister & Sewn Studio" with the scopes `read_products` and `read_inventory`, release a version, and install it on the store.
2. In Supabase, add the function secrets `SHOPIFY_SHOP` (the myshopify domain), `SHOPIFY_CLIENT_ID` and `SHOPIFY_CLIENT_SECRET` (from the app's Settings).
3. Deploy the function with Verify JWT turned off. It checks Shopify's signature and staff sign-in itself.
4. In the Studio's Admin screen, click Sync from Shopify. The first run imports everything and turns on live updates.
