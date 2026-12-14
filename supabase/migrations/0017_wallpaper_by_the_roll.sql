-- Wallpaper sold by the roll (Claire Templer): how Shopify says it is sold, and its shipping note, as the store states them.
alter table public.products add column if not exists sold_by text;
alter table public.products add column if not exists ship_note text;
