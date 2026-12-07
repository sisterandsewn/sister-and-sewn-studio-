-- Colour descriptors per colourway, from Shopify's custom.colourways ("Tequila: raspberry red and saffron on butter yellow", one line each).
alter table public.products add column if not exists colourways text;
