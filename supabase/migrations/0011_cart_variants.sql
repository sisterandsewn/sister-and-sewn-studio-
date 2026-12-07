-- Add to cart: the Shopify variants a designer can send to the sisterandsewn.com cart.
-- products.variants: [{ "id": "44532733476963", "colourway": "Tequila", "kind": "yard" | "sample", "price": 165, "available": true }]
alter table public.products add column if not exists variants jsonb;
alter table public.exchange_lots add column if not exists variant_id text;
