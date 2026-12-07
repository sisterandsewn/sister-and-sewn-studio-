-- Width as shown to designers ("54 in", "132 to 140 cm"). width_in stays numeric for calculators.
alter table public.products add column if not exists width_text text;
