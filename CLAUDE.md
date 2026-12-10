# Sister & Sewn Studio

A mobile-first web app (PWA) for interior designers: a sourcing companion for Sister & Sewn's artist-led textiles and wallcoverings, the Trade Exchange, and recirculation partners. It is not a shop. Designers buy on sisterandsewn.com (Shopify), which stays the store of record.

Stack: React + Vite (plain JavaScript), Supabase (Postgres, Auth, Storage, Edge Functions in Deno), Anthropic API for the AI Desk. Deployed as a static site (Vercel or Netlify).

## Non-negotiable rules

1. **Never invent product data.** Every product fact on screen (price, width, repeat, content, lead time, yardage, stock) comes from the database. Empty fields show "Not provided". House fact from Sister & Sewn: every catalog fabric is 54 inches wide (the repeat varies by design), and every catalog wallpaper is 28 inches wide, unless the product says otherwise. Minimums: 2 yards of fabric, 5 linear yards of wallpaper. Not Trade Exchange pieces, and not the Haines Classic Collection, which shows its width as the range "132 to 140 cm" (printed in London; width varies by design). Haines is always "Haines Collection", never "Sister & Sewn ×". ("Ribbon" in a pattern name, such as Daisy Ribbon, is a fabric design, not a trim.) Scale is defined by Sister & Sewn on the larger side of the repeat: Small under 7 in, Medium 7 to 18 in, Large over 18 in. It is stored in Shopify's custom.scale. Colour descriptors per colourway live in Shopify's custom.colourways, one line each ("Tequila: raspberry red and saffron on butter yellow"). The AI may only refer to records returned by the search tool, and the server checks every id before returning it.
2. **Availability is labelled.** Catalog items: "Made to order · lead time". Exchange pieces: measured yardage, ready to ship. Partner items: "Listed by [partner], checked [date]".
3. **Trade pricing.** Matches sisterandsewn.com: 20% off Sister & Sewn fabric and wallpaper; 10% off Trade Exchange pieces and ready-to-ship pillows; Haines Collection is ordered by quote (no trade price shown); partner items carry no trade discount. The Studio is trade only, so cards show the trade price above retail. A header switch (Trade + retail, Retail only, Hide prices) lets a designer show the screen to a client; it is remembered on that device.
4. **Client view never receives trade prices, SKUs, supplier or partner names, or partner links.** Build it from an allow-list of fields, not by hiding fields with CSS.
5. **Recirculation partners (beta, goodwill; both paused with partners.active = false until they give permission, which hides their listings everywhere):** Haines Collection (Shopify product feed) and Fabricland Folly by Katharine Hable (two eBay shops: FabriclandFolly, FoundtheBestFabric). Not Sister & Sewn SKUs, no commission, link out to the partner to buy. ffolle is a signed maker, not a partner.
6. **Holds:** Exchange pieces only, trade members only. 3 business days (ending 5 pm Central), no renewals; at most 3 active holds per designer. Partner pieces cannot be held. Ready-to-ship pillows: a trade member can request to reserve one; staff approve in the Desk and it is reserved for 2 business days (5 pm Central); an unanswered request lapses at 5 pm Central the next business day; requests and reserves count toward the 3. No swatch holds: a designer can ask the Desk about a sample. Not every piece can be sampled, but staff can often arrange one. Designers can also request a quote for additional yardage through the Desk; more may be available, though not always.
7. **The Desk:** AI drafts, staff approve. Nothing reaches a designer without approval.
8. **Trade only.** New accounts start as pending and see only a waiting screen until staff approve them in Admin. Catalog, Exchange, partner, maker and story data are readable only by approved trade members and staff (is_trade() in row-level security). Designers cannot change their own role or approval.
9. Secrets (Anthropic key, Supabase service key) live only in Supabase Edge Function secrets. Never in client code or the repo.
10. Do not modify the live Shopify store from this project without explicit approval.

## Brand and voice

- Colors: espresso #2A211C (text), oxblood #6B2334 (primary actions), aubergine #5C2F47, antique gold #B89A6A / #C9A24B (rules, labels), warm cream #FAF4E8 (ground), deeper cream #F1E9DB (panels).
- Type: Cormorant Garamond for headlines, product names and briefs; Jost (light 300 body) for UI; Courier Prime only for small typed details (dates, stamps, record fields, navigation labels).
- Direction: cream ground, one gold-highlighted word per headline, typed archive cards for records and requests, project cards tinted by their own rooms. No decorative illustrations, sewing motifs or object icons; product photography carries the visuals. One exception: the painted room (public/img/studio-welcome-*.jpg, from Canva) on the welcome screen only, with the name and button set in live type, never baked into the image.
- Look: an editorial design publication meets an organized textile showroom. Generous space, hairline gold rules, portrait product images, quiet text links. No shadows, gradients, outlined or stroked text, emoji, or text over busy pattern.
- Voice: calm and precise. No exclamation points, no em dashes, no urgency language, never the word "cloth". Use "The Founding Collection", "Studio Release", "the Trade Exchange".

## Layout

- `src/pages/` one file per screen: Today, Ask, Collections (fabric and wallpaper from the collections and makers), Exchange (the Trade Exchange: remnants of fabric, wallpaper and trim), Pillows (ready-to-ship pillows, kept separate from the Exchange), Projects, Makers, Desk (staff), Admin (staff), SignIn, ClientView.
- Ready-to-ship pillows are sewn by a hired seamstress: never label them as sewn by the sisters. "Sewn in house" is fine. Pillows are not held like Exchange pieces; designers can request to reserve one (staff approve, 2 business days) or request a quote for more. The Studio catalog holds only Fabric and Wallpaper product types; inserts, add-ons and services are not shown.
- Editorial content (makers, stories) comes from the Shopify store's collections and Journal. Use her words; do not write new maker biographies.
- Ordering: the Studio never takes payment. "Add to cart" sends the chosen Shopify variant to the sisterandsewn.com cart (`/cart/add?id=&quantity=`); the designer signs in there and checks out, where trade pricing and free trade samples (the TRADE — Free samples discounts) apply. Collections fabric has a 2-yard minimum; Haines Collection yardage is by quote. Calculators (`/calculate`) give starting-point estimates on 54-inch fabric and wallpaper by the linear yard; the workroom or installer has the final say.
- `src/components/` shared pieces (ProductCard, Swatch, Nav, OrderBox).
- `supabase/migrations/` schema and row-level security. Every table has RLS on.
- `supabase/functions/desk-search/` the AI search used by Ask and the Desk.
- `supabase/functions/shopify-sync/` read-only sync of the Shopify catalog and Trade Exchange (Dev Dashboard app, client credentials, product and inventory webhooks).
- `seed/` CSV snapshots exported from Shopify, a backup import through the Admin screen.
