-- Ready-to-ship pieces live in exchange_lots with a category:
--   pillow (Ready-to-Ship Pillows), fabric, wallpaper, trim, other (Trade Exchange remnants).
-- The Shopify sync sets it; this backfills rows already there.
alter table public.exchange_lots add column if not exists category text;
update public.exchange_lots set category = case
  when type = 'Pillow' or type ~* '^\d+\s*x\s*\d+' or collections ilike '%Ready-to-Ship Pillows%' then 'pillow'
  when type = 'Wallpaper' then 'wallpaper'
  when type = 'Trim' or tags ilike '%Trim%' then 'trim'
  when type in ('Fabric', '') or type is null then 'fabric'
  else 'other' end
where category is null;

-- Holds stay with Trade Exchange remnants. Ready-to-ship pillows are bought directly.
create or replace function public.place_hold(p_lot text, p_reason text default 'standard') returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_end timestamptz; v_count int; d date := (now() at time zone 'America/Chicago')::date; n int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in to hold a piece'; end if;
  if (select trade_status from profiles where id = auth.uid()) <> 'approved' then raise exception 'Holds are for trade members'; end if;
  if (select category from exchange_lots where id = p_lot) = 'pillow' then raise exception 'Pillows ship ready to use and cannot be held'; end if;
  delete from holds where ends_at < now();
  if exists (select 1 from holds where lot_id = p_lot) then raise exception 'This piece is already held'; end if;
  select count(*) into v_count from holds where user_id = auth.uid();
  if v_count >= 3 then raise exception 'You can hold up to 3 pieces at a time'; end if;
  while n < 3 loop d := d + 1; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
  v_end := (d + time '17:00') at time zone 'America/Chicago';
  insert into holds (lot_id, user_id, reason, ends_at) values (p_lot, auth.uid(), 'standard', v_end);
  return v_end;
end $$;
grant execute on function public.place_hold(text, text) to authenticated;
